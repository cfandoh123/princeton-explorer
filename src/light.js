import * as T from 'three'
import { air } from './weather'
import { yieldTask } from './loadSlices'
import { glow, glowSteps, glowStrength } from './glow'

// Only sample repeated vegetation once per program. Explicit requests
// include hand-picked variants even if they share a material.
export function* campusShaders(meshes) {
  const seen = new Set()
  for (const mesh of meshes) {
    const required = mesh.userData.prepareShader
    if (mesh.isInstancedMesh && mesh.material.isMeshLambertMaterial && mesh.material.vertexColors) {
      const key = Number(!!mesh.instanceColor) + ':' + mesh.material.customProgramCacheKey()
      if (!required && seen.has(key)) continue
      seen.add(key)
    } else if (!required) continue
    yield mesh
  }
}

// The moving models and horizon arrive after the static campus. Sample
// their common materials without compiling every hand, door and hill tile.
// This is only a warmup list. Three still chooses the actual program.
export function viewShaders(models) {
  const samples = new Map()
  for (const model of models) {
    model.traverse((mesh) => {
      if (!mesh.isMesh) return
      const m = mesh.material
      if (!m || Array.isArray(m) || (m.transparent && !m.isMeshStandardMaterial)) return
      if (mesh.isInstancedMesh && !mesh.instanceColor) return
      const key = [
        m.type,
        m.customProgramCacheKey(),
        !!mesh.instanceColor,
        m.vertexColors,
        !!m.map,
        m.transparent,
        m.side,
      ].join(':')
      if (!samples.has(key)) samples.set(key, mesh)
    })
  }
  return samples.values()
}

// The desktop terrain is a single 64 MiB canvas. Upload complete bands
// between input turns. Keep the original image for GL context restoration.
export function uploadTerrain(renderer, texture) {
  // Keep the ordinary texture path synchronous, including setup errors.
  if (!texture.isCanvasTexture || !texture.image) return renderer.initTexture(texture)
  const { width, height } = texture.image
  // Three may resize oversized images. Let its normal path handle them.
  if (height < 4096 || Math.max(width, height) > renderer.capabilities.maxTextureSize)
    return renderer.initTexture(texture)
  return uploadBands(renderer, texture, width, height)
}

async function uploadBands(renderer, texture, width, height) {
  // A separate CPU source avoids a framebuffer copy from the empty target.
  const source = texture.clone()
  const band = new T.Box2(),
    dest = new T.Vector2()
  try {
    texture.source.dataReady = false
    texture.mipmapsAutoUpdate = false
    renderer.initTexture(texture)
    texture.source.dataReady = true
    for (let y = 0; y < height; y += 1024) {
      const end = Math.min(height, y + 1024)
      // The browser flips a canvas before selecting the source rectangle.
      band.min.set(0, y)
      band.max.set(width, end)
      texture.mipmapsAutoUpdate = end === height
      renderer.copyTextureToTexture(source, texture, band, dest.set(0, y))
      if (end !== height) await yieldTask()
    }
    return
  } catch {
    // Re-upload the complete map if the browser rejected a subregion.
    texture.needsUpdate = true
  } finally {
    texture.source.dataReady = true
    texture.mipmapsAutoUpdate = true
  }
  renderer.initTexture(texture)
}

// Contact shading from the depth of the same frame. No second scene traversal.
// Depth stored by the perspective camera is inverted back to metres.
// `night` runs from 0 in daylight to 1 after dark.
export function photographicLight(renderer, night = { value: 0 }) {
  const size = new T.Vector2()
  const halo = glow(renderer)
  let steps = 0
  const depth = new T.DepthTexture(1, 1, T.UnsignedIntType)
  const target = new T.WebGLRenderTarget(1, 1, {
    colorSpace: T.SRGBColorSpace,
    depthTexture: depth,
    samples: Math.min(4, renderer.capabilities.maxSamples),
  })
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const uniforms = {
    wetPass: air.wetPass,
    up: { value: new T.Vector3() },
    frameMap: { value: target.texture },
    depthMap: { value: depth },
    stepUV: { value: new T.Vector2() },
    lens: { value: new T.Vector2() },
    limits: { value: new T.Vector2() },
    glowMap: { value: null },
    glow: { value: 0 },
    sunny: { value: 1 },
  }
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 at;
  void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
  uniform sampler2D frameMap,glowMap;
  uniform float glow,sunny;
  uniform bool wetPass;
  uniform vec3 up;
  uniform highp sampler2D depthMap;
  uniform vec2 stepUV,lens,limits;
  varying vec2 at;
  float dist(vec2 uv){
    float d=texture2D(depthMap,uv).x;
    return limits.x/(1.-d*(1.-limits.x/limits.y));
  }
  vec3 positionAt(vec2 uv){
    return dist(uv)*vec3((uv-.5)*lens,-1.);
  }
  vec3 smallest(vec3 a, vec3 b){return abs(a.z)<abs(b.z)?a:b;}
  float occlusion(float d, float noise){
    if(d>310.)return 0.;
    vec2 dx=vec2(stepUV.x,0.),dy=vec2(0.,stepUV.y);
    vec3 P=vec3((at-.5)*lens,-1.)*d;
    vec3 X=smallest(positionAt(at+dx)-P,P-positionAt(at-dx));
    vec3 Y=smallest(positionAt(at+dy)-P,P-positionAt(at-dy));
    vec3 N=normalize(cross(X,Y));
    // A tightly spaced inner ring for small objects and a wider one for walls.
    float radius=min(84.,(1.58+d*.049)/(lens.y*stepUV.y*d));
    float a=noise*6.283185;
    vec2 spoke=vec2(cos(a),sin(a));
    float sum=0.;
    for(int i=0;i<18;i++){
      float f=(float(i)+.7)/18.;
      vec2 uv=at+round(spoke*(1.35+f*f*radius))*stepUV;
      vec3 off=positionAt(uv)-P;
      float l=length(off)+.0001;
      float elev=dot(N,off)/l;
      float falloff=1.-smoothstep(.1+d*.009,1.6+d*.065,l);
      sum+=max(0.,elev-.096)*falloff;
      spoke=mat2(-.73737,.67549,-.67549,-.73737)*spoke;
    }
    return min(.7,sum*.169)*(1.-smoothstep(185.,310.,d));
  }
  // Wet surfaces write their reflectivity in the unused alpha channel.
  // Follow the mirrored sight line in the same depth image, fading to the
  // approximate sky reflection at silhouettes and off-screen boundaries.
  vec2 projectRay(vec3 p){return .5-p.xy/(p.z*lens);}
  vec3 reflectedLightAt(vec3 base, float d, float film){
    vec3 p=vec3((at-.5)*lens,-1.)*d;
    vec3 ray=reflect(normalize(p),up);
    if(dot(ray,up)<.015)return base;
    float start=.035;
    for(int i=1;i<=15;i++){
      float end=.085+.09*float(i*i);
      vec3 q=p+end*ray;
      vec2 uv=projectRay(q);
      if(q.z>-.15||any(greaterThan(abs(uv-.5),vec2(.5))))break;
      float hit=dist(uv);
      if(hit+q.z>0.){start=end;continue;}
      for(int j=0;j<4;j++){
        float middle=(start+end)*.5;
        vec3 m=p+middle*ray;
        if(dist(projectRay(m))+m.z>0.)start=middle;
        else end=middle;
      }
      q=p+end*ray;
      uv=projectRay(q);
      float weight=1.-smoothstep(.15,.65,abs(dist(uv)+q.z));
      weight*=smoothstep(.08,.4,dot(q-p,up));
      weight*=1.-smoothstep(.42,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
      vec2 blur=stepUV*vec2(1.2,2.8);
      vec3 reflected=.44*texture2D(frameMap,uv).rgb+.28*texture2D(frameMap,uv+blur).rgb+.28*texture2D(frameMap,uv-blur).rgb;
      return mix(base,reflected,film*weight);
    }
    return base;
  }
  void main(){
    float d=dist(at);
    float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
    vec4 sampleColor=texture2D(frameMap,at);
    vec3 col=sampleColor.rgb;
    if(wetPass && sampleColor.a<.986 && d<80.)
      col=reflectedLightAt(col,d,1.-sampleColor.a);
    float ao=occlusion(d,noise);
    // Corner shade is the sky's light being cut off. Full sun fills most of it in.
    ao*=1.-.42*smoothstep(.42,.95,dot(col,vec3(.2126,.7152,.0722)));
    col*=1.-ao*vec3(1.,.982,.941);
    col+=glow*texture2D(glowMap,at).rgb;
    // Mild toe for shaded areas and a gradual roll-off on sunlit plaster.
    float L=dot(col,vec3(.2126,.7152,.0722));
    col=mix(col,vec3(L),.068);
    col=col*(1.16*col+.069)/(col*(.283*col+.786)+.103);
    col=clamp(col,0.,1.);
    // In sunshine, shade leans to the blue of the sky and lit surfaces to the
    // warmth of the sun, with a little more contrast between the two.
    float lit=dot(col,vec3(.2126,.7152,.0722));
    col*=mix(vec3(1.),mix(vec3(.955,.985,1.05),vec3(1.035,1.005,.95),smoothstep(.1,.78,lit)),sunny);
    col=mix(col,col*col*(3.-2.*col),.13*sunny);
    // Contrast deepens colour as well. Take that part back out.
    col=mix(col,vec3(dot(col,vec3(.2126,.7152,.0722))),.09*sunny);
    vec2 corner=at-.5;
    col*=1.-.31*dot(corner,corner);
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
    gl_FragColor.rgb+=(noise-.5)*.007;
  }`,
    }),
  )
  quad.frustumCulled = false
  function draw(scene, cam, backdrop) {
    if (!backdrop) return renderer.render(scene, cam)
    const background = scene.background, autoClear = renderer.autoClear
    try {
      backdrop(renderer)
      renderer.clearDepth()
      renderer.autoClear = false
      scene.background = null
      renderer.render(scene, cam)
    } finally {
      renderer.autoClear = autoClear
      scene.background = background
    }
  }
  function present(scene, cam, low, backdrop) {
    if (low) return draw(scene, cam, backdrop)
    renderer.getDrawingBufferSize(size)
    target.setSize(size.x, size.y)
    uniforms.stepUV.value.set(1 / size.x, 1 / size.y)
    const M = cam.projectionMatrix.elements
    uniforms.lens.value.set(2 / M[0], 2 / M[5])
    uniforms.limits.value.set(cam.near, cam.far)
    air.wetPass.value = !!scene.userData.outdoors && air.damp.value > .3
    try {
      renderer.setRenderTarget(target)
      try {
        draw(scene, cam, backdrop)
      } finally {
        renderer.setRenderTarget(null)
      }
      // A lit room is as bright after dark as by day, so only the open air
      // follows the hour.
      const dark = scene.userData.outdoors ? night.value : 0
      const light = halo(target.texture, size.x, size.y, steps, dark)
      uniforms.glowMap.value = light ?? target.texture
      uniforms.glow.value = light ? glowStrength(dark) / steps : 0
      // The sun's colouring fades under cloud, after dark and indoors.
      uniforms.sunny.value = scene.userData.outdoors ? (1 - dark) * (1 - .75 * air.overcast.value) : 0
      if (air.wetPass.value) {
        const m = cam.matrixWorld.elements
        uniforms.up.value.set(m[1], m[5], m[9])
      }
      renderer.render(quad, camera)
    } finally {
      air.wetPass.value = false
    }
  }
  // The glow has more copies of the picture on the heavier graphics levels.
  present.quality = (level) => {
    steps = glowSteps[level] ?? 0
  }
  // Submit window materials in one batch before the first outdoor draw.
  // The interior itself uses a different set of lights and fog.
  present.prepareModel = (model, scene, cam, low) => {
    const previous = renderer.getRenderTarget()
    try {
      if (!low) renderer.setRenderTarget(target)
      renderer.compile(model, cam, scene)
    } finally {
      renderer.setRenderTarget(previous)
    }
  }
  // Compile the terrain with the same lights, fog, shadows and output
  // space used by the first draw. Upload the 4K map once it is complete.
  present.prepareGround = (mesh, scene, cam, low) => {
    const previous = renderer.getRenderTarget()
    renderer.shadowMap.enabled = !low
    const finish = low ? null : renderer.compileAsync(quad, camera)
    try {
      if (!low) renderer.setRenderTarget(target)
      const soil = renderer.compileAsync(mesh, cam, scene)
      return Promise.all([finish, soil, uploadTerrain(renderer, mesh.material.map)])
    } finally {
      renderer.setRenderTarget(previous)
    }
  }
  return present
}
