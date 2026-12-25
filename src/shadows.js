import * as T from 'three'
import { lightweight } from './quality'

// The sun's shadows come from two pictures taken from the sun. A sharp one
// follows the visitor. A wide one takes in the neighbourhood, so a hall
// across the lawn and the campus seen from the air keep their shadows.
// Three.js draws one shadow picture per light, so the wide picture belongs
// to a second light that gives no light of its own. It must come straight
// after the sun among the scene's lights.

// Sharp shadows reach this far around the visitor, wider from the air.
export const nearReach = (height) => T.MathUtils.clamp(77 + Math.max(0, height - 12) * 2.15, 77, 288)
// The wide picture: most of what a walker sees, and the whole campus from high up.
export const wideReach = (height) => T.MathUtils.clamp(600 + Math.max(0, height - 12) * 5.5, 600, 1500)

const right = new T.Vector3(),
  over = new T.Vector3(),
  up = new T.Vector3(0, 1, 0)
// Move the middle of a shadow picture by whole dots only. A picture that
// slides by part of a dot makes every shadow edge crawl as the visitor walks.
export function onGrain(point, toSun, dot) {
  right.crossVectors(up, toSun)
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0)
  right.normalize()
  over.crossVectors(toSun, right).normalize()
  const a = point.dot(right),
    b = point.dot(over)
  return point
    .addScaledVector(right, Math.round(a / dot) * dot - a)
    .addScaledVector(over, Math.round(b / dot) * dot - b)
}

// What three.js does for each sun-like light, as its lighting code has it.
// The packaged copy drops the blank lines, so the two are compared without
// regard to spacing.
const stock = `directionalLight = directionalLights[ i ];
getDirectionalLightInfo( directionalLight, directLight );
#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
directionalLightShadow = directionalLightShadows[ i ];
directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
#endif
RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`
const loop = /directionalLight = directionalLights\[ i \];[\s\S]*?RE_Direct\([^;]*;/
const spaced = (text) => text.replace(/\s+/g, ' ').trim()
// The first light is the sun and reads both pictures. The second only
// carries the wide picture, so it is left out of the lighting.
const twoPictures = `		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2

			#if UNROLLED_LOOP_INDEX == 0

		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		if ( directLight.visible && receiveShadow ) directLight.color *= nearAndWideShadow();
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

			#endif

		#else

${stock}

		#endif
`
const reader = `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2

	float nearAndWideShadow() {

		// Both pictures are flat views from the sun, so their fourth number is one.
		vec2 margin = min( vDirectionalShadowCoord[ 0 ].xy, 1.0 - vDirectionalShadowCoord[ 0 ].xy );
		float sharp = smoothstep( 0.012, 0.1, min( margin.x, margin.y ) );
		float shade = 1.0;

		if ( sharp > 0.0 ) shade = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );

		if ( sharp < 1.0 ) shade = mix( getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ), shade, sharp );

		return shade;

	}

#endif
`
// Returns the two shader pieces with the wide picture read in. Throws when
// a new version of three.js has changed the text this relies on.
export function shadowChunks(chunks) {
  const found = chunks.lights_fragment_begin.match(loop)
  if (!found || spaced(found[0]) !== spaced(stock))
    throw Error('The sun’s lighting loop in three.js has changed. Update src/shadows.js.')
  return {
    lights_fragment_begin: chunks.lights_fragment_begin.replace(loop, twoPictures),
    shadowmap_pars_fragment: chunks.shadowmap_pars_fragment + reader,
  }
}
if (!T.ShaderChunk.shadowmap_pars_fragment.includes('nearAndWideShadow'))
  Object.assign(T.ShaderChunk, shadowChunks(T.ShaderChunk))

const ground = new T.Vector3()
function aim(light, eye, toSun, reach, away) {
  const camera = light.shadow.camera
  Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach })
  camera.updateProjectionMatrix()
  light.target.position.copy(onGrain(ground.set(eye.x, 0, eye.z), toSun, (2 * reach) / light.shadow.mapSize.x))
  light.position.copy(light.target.position).addScaledVector(toSun, away)
}

export function sunShadows(sun, renderer) {
  const wide = new T.DirectionalLight(0x000000, 0)
  wide.castShadow = true
  // Drawn only when asked: a walk across the lawn does not change it.
  wide.shadow.autoUpdate = false
  wide.shadow.radius = 1.3
  const never = new T.Vector3(1e6, 0, 0)
  const nearAt = never.clone(),
    wideAt = never.clone()
  let nearTime = 0,
    wideTime = 0,
    wideDrawn = -Infinity,
    casting = 0
  return {
    light: wide,
    // How far out buildings must cast for the picture about to be drawn:
    // zero when only the sharp picture is due.
    get casting() {
      return renderer.shadowMap.needsUpdate && wide.shadow.needsUpdate ? casting : 0
    },
    // Phones and the lighter levels draw no shadows, and so no second light.
    refresh(level) {
      wide.visible = !lightweight(level)
      const size = level === 'maximum' ? 4096 : 2048
      if (wide.shadow.mapSize.x !== size) {
        wide.shadow.mapSize.set(size, size)
        wide.shadow.map?.dispose()
        wide.shadow.map = null
      }
      nearAt.copy(never)
      wideAt.copy(never)
    },
    follow(eye, toSun, ms) {
      // A high flight sees a much wider shadow map. Keep its center stable
      // instead of rebuilding all casters every half second at sprint speed.
      const step = Math.min(64, 20 + Math.max(0, eye.y - 18) * 0.75)
      if (nearAt.distanceTo(eye) > step || Math.abs(ms - nearTime) > 45000) {
        nearAt.copy(eye)
        nearTime = ms
        aim(sun, eye, toSun, nearReach(eye.y), 300)
        renderer.shadowMap.needsUpdate = true
      }
      if (!wide.visible) return
      // Nothing casts a shadow once the sun is down.
      const lit = sun.intensity > 0
      const reach = wideReach(eye.y)
      const now = performance.now()
      // The sun moves a quarter of a degree a minute. While the clock runs
      // fast, redraw at most three times a second.
      const moved = wideAt.distanceTo(eye) > reach * 0.16
      const turned = Math.abs(ms - wideTime) > 90000 && now - wideDrawn > 330
      if (lit && (moved || turned || !wide.shadow.map)) {
        wideAt.copy(eye)
        wideTime = ms
        wideDrawn = now
        // Far enough towards the sun to see over everything in the picture.
        const away = reach * 1.42 + 160
        const camera = wide.shadow.camera
        camera.near = 1
        camera.far = 2 * away
        aim(wide, eye, toSun, reach, away)
        const dot = (2 * reach) / wide.shadow.mapSize.x
        wide.shadow.normalBias = 1.15 * dot
        wide.shadow.bias = -0.3 * dot / camera.far
        casting = reach
        wide.shadow.needsUpdate = true
        renderer.shadowMap.needsUpdate = true
      }
    },
  }
}
