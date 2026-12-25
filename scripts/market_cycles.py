"""Render a Red Door daylight comparison from scripts/market-views.mjs.

Run in a separate, background Blender 4.5 process. Only the procedural model
is used. Camera, sun direction, instance transforms and tints come from the
browser. The lamps, environment and surface responses are approximations.
"""

import base64
import json
import math
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Matrix, Vector


def add(scene, name, data):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    return obj


def daylight(scene, view):
    """Use the scene's native Y-up coordinates for the camera and lights."""
    scene.world = bpy.data.worlds.new("Day")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.79, 0.91, 1, 1)
    background.inputs["Strength"].default_value = 0.74
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -0.12

    camera = bpy.data.cameras.new("Red Door")
    scene.camera = add(scene, "Comparison", camera)
    scene.camera.matrix_world = Matrix(np.array(view["camera"]).reshape(4, 4).T)
    # Three.js specifies the vertical field of view, even in portrait mode.
    camera.sensor_fit = "VERTICAL"
    camera.lens = camera.sensor_height / (2 * math.tan(math.radians(view["fov"]) / 2))
    camera.clip_start = 0.035

    def lamp(name, location, energy, size, target, tint=(1, 0.87, 0.71)):
        area = bpy.data.lights.new(name, "AREA")
        src = add(scene, name, area)
        src.location = location
        src.rotation_euler = (
            (Vector(target) - src.location).to_track_quat("-Z", "Y").to_euler()
        )
        area.energy = energy
        area.shape = "DISK"
        area.size = size
        area.color = tint

    for z in (4.3, 1.5, -1.3, -4, -7, -11, -15, -19):
        lamp("strip", (-1, 3.15, z), 66, 2, (-1, 0, z))
        lamp("east", (-4.2, 2, z), 140, 3, (1, 0, z), (0.93, 0.96, 1))
    lamp("north", (2, 2.7, 6.1), 410, 4, (1, 0, -0.8), (0.85, 0.93, 1))
    lamp("canopy", (3.5, 2.53, 1.3), 216, 4, (3.5, 0.93, 1.3))
    lamp("store", (8.1, 2.95, 1.3), 147, 3, (8, 0, 1))
    panel = bpy.data.lights.new("Sun", "SUN")
    sun = add(scene, view["time"], panel)
    sun.rotation_euler = (-Vector(view["sun"])).to_track_quat("-Z", "Y").to_euler()
    panel.energy = 8.15
    panel.color = (1, 0.93, 0.82)
    panel.angle = 0.018


def alpha_output(nodes, link, alpha, part):
    """Three.js tests opacity before discarding a texel, then blends if enabled."""

    def math_node(operation, a, b):
        op = nodes.new("ShaderNodeMath")
        op.operation = operation
        for value, socket in zip((a, b), op.inputs):
            if isinstance(value, (float, int)):
                socket.default_value = value
            else:
                link(value, socket)
        return op.outputs[0]

    if part["opacity"] < 1:
        alpha = math_node("MULTIPLY", alpha, part["opacity"])
    if part["alphaTest"] <= 0:
        return alpha
    below = math_node("LESS_THAN", alpha, part["alphaTest"])
    keep = math_node("SUBTRACT", 1, below)
    return math_node("MULTIPLY", keep, alpha) if part["transparent"] else keep


def surface(part, image_path):
    mat = bpy.data.materials.new(part["name"] or "Prop")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    link = mat.node_tree.links.new
    shader = nodes["Principled BSDF"]
    tint = nodes.new("ShaderNodeVertexColor")
    tint.layer_name = "Tint"
    color = tint.outputs["Color"]
    opacity = part["opacity"]
    if "map" in part:
        image_path.write_bytes(
            base64.b64decode(part["map"].split(",", 1)[1], validate=True)
        )
        texture = nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(image_path))
        if part.get("colorSpace") != "srgb":
            texture.image.colorspace_settings.name = "Non-Color"
        multiply = nodes.new("ShaderNodeMixRGB")
        multiply.blend_type = "MULTIPLY"
        multiply.inputs[0].default_value = 1
        link(color, multiply.inputs[1])
        link(texture.outputs["Color"], multiply.inputs[2])
        color = multiply.outputs[0]
        if part["transparent"] or part["alphaTest"] > 0:
            alpha = alpha_output(nodes, link, texture.outputs["Alpha"], part)
            link(alpha, shader.inputs["Alpha"])
    else:
        coverage = opacity if part["transparent"] else 1
        shader.inputs["Alpha"].default_value = (
            coverage if opacity >= part["alphaTest"] else 0
        )
    link(color, shader.inputs["Base Color"])
    if "light" in part["name"]:
        link(color, shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = 4
    if "metal" in part["name"]:
        shader.inputs["Metallic"].default_value = 0.78
        shader.inputs["Roughness"].default_value = 0.27
    if opacity < 1:
        shader.inputs["Roughness"].default_value = 0.1
    elif part["name"] == "Red Door · matte floor":
        shader.inputs["Roughness"].default_value = 0.27
    return mat


def add_part(scene, part, image_path):
    # Three.js sends column-major matrices. The arrays below already hold
    # their transposes for row-vector multiplication.
    vertices = np.array(part["position"]).reshape(-1, 3)
    matrices = np.array(part["matrices"]).reshape(-1, 4, 4)
    instances = len(matrices)
    world = np.column_stack([vertices, np.ones(len(vertices))]) @ matrices
    position = world[:, :, :3].reshape(-1, 3)
    offsets = np.arange(instances)[:, None, None] * len(vertices)
    faces = (np.array(part["index"]).reshape(-1, 3) + offsets).reshape(-1, 3)
    mesh = bpy.data.meshes.new(part["name"] or "Prop")
    mesh.from_pydata(position.tolist(), [], faces.tolist())
    add(scene, mesh.name, mesh)

    if "normal" in part:
        normals = np.array(part["normal"]).reshape(-1, 3)
        # A cofactor matrix handles flattened instances without an inverse.
        a, b, c = matrices[:, :3, :3].transpose(1, 0, 2)
        cofactor = np.stack([np.cross(b, c), np.cross(c, a), np.cross(a, b)], axis=1)
        transformed = (normals @ cofactor).reshape(-1, 3)
        transformed /= np.maximum(
            np.linalg.norm(transformed, axis=1, keepdims=True), 1e-12
        )
        mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
        mesh.normals_split_custom_set_from_vertices(transformed.tolist())

    tint = mesh.color_attributes.new(name="Tint", type="FLOAT_COLOR", domain="POINT")
    rgb = np.repeat(np.array(part["colors"]).reshape(-1, 3), len(vertices), axis=0)
    if "vertexColors" in part:
        rgb *= np.tile(np.array(part["vertexColors"]).reshape(-1, 3), (instances, 1))
    rgba = np.column_stack([rgb, np.ones(len(rgb))])
    tint.data.foreach_set("color", rgba.astype("f").ravel())
    if "map" in part:
        uv = np.array(part["uv"]).reshape(-1, 2)
        corners = uv[faces.ravel() % len(vertices)]
        mesh.uv_layers.new().data.foreach_set("uv", corners.astype("f").ravel())
    mesh.materials.append(surface(part, image_path))


def render(folder):
    if not bpy.app.background:
        raise RuntimeError("Run this comparison in a background Blender process")
    view = json.loads((folder / "reference.json").read_text(encoding="utf-8"))
    if not view.get("sun") or view["sun"][1] <= 0:
        raise ValueError("Export a daylight Red Door view such as winter or number")
    scene = bpy.data.scenes.new("Red Door reference")
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.max_bounces = 6
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1200
    scene.render.resolution_y = round(1200 / view["aspect"])
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(folder / "cycles.png")
    daylight(scene, view)
    with TemporaryDirectory() as scratch:
        for i, part in enumerate(view["meshes"]):
            if part["name"] != "patio sky":
                # Earlier camera exports only carried the effective opacity.
                part.setdefault("transparent", part["opacity"] < 1)
                add_part(scene, part, Path(scratch) / f"{i}.png")
        bpy.ops.render.render(scene=scene.name, write_still=True)


if __name__ == "__main__":
    if not bpy.app.background or "--" not in sys.argv or sys.argv[-2] != "--":
        raise SystemExit(
            "Run blender -b --factory-startup --python-exit-code 1 -P scripts/market_cycles.py -- <run folder>"
        )
    render(Path(sys.argv[-1]).resolve())
