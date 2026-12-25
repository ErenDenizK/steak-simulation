"""Builds the part of the kitchen that never moves and bakes its light.

Usage: python build.py SCANS_DIR OUTPUT_DIR [--samples N] [--atlas PIXELS] [--only STEP]

Needs Python 3.13 with `bpy` (the official Blender module) and `pillow`. The script works in the
coordinates of the game (x right, y up, z toward the viewer, 10 units per meter) and converts them
to Blender's at the last moment. The sun is not baked: the game draws it live, so that the steak
and the spoon can cast shadows. Everything else that lights the scene is baked.
"""

import argparse
import math
import time
from pathlib import Path

import bpy  # Load it first: it makes the other Blender modules available.
import addon_utils
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

PAN_HEIGHT = 0.52
WALL_Z = -4.4
HANDLE_ANGLE = -0.62
SUN_DIRECTION = (-6.0, 4.9, -2.2)
SUN_STRENGTH = 17.0
SUN_COLOR = (1.0, 0.83, 0.62)
WINDOW_TARGET = (0.0, 0.55, 0.0)
"""Windows as seen from the pan: middle and radiance. The one behind the pan is the back light that
makes butter and crust shine; it is above the picture."""
WINDOWS = (((-5.0, 4.0, -1.9), 10.0), ((-1.3, 3.7, -4.3), 4.0))
WINDOW_COLOR = (1.0, 0.95, 0.88)
"""Panes that shape the sun: size, bar width, count, and middle, seen from the sun. The origin is
`WINDOW_TARGET`. Keep these numbers equal to `src/rendering/window-light.ts`."""
SUN_PANE, SUN_BAR = 1.95, 0.1
SUN_COLUMNS, SUN_ROWS = 3, 4
SUN_WINDOW_MIDDLE = (-0.2, -1.325)
ROOM_STRENGTH = 0.45
ROOM_TURN = 1.2
"""Lightest value that the light map can store, as the radiance of a white surface."""
LIGHT_MAP_RANGE = 4.0

"""Place of each object in the light atlas: x, y, width, height, as fractions."""
ATLAS = {
    "counter": (0.0, 0.0, 0.5, 0.265),
    "wall": (0.5, 0.0, 0.5, 0.21),
    "hob": (0.0, 0.27, 0.24, 0.24),
    "pan": (0.25, 0.27, 0.74, 0.37),
    "pan_handle": (0.25, 0.65, 0.36, 0.17),
    "board": (0.0, 0.52, 0.24, 0.24),
    "grate": (0.0, 0.77, 0.23, 0.22),
    "leaning_board": (0.62, 0.65, 0.18, 0.18),
    "brass_pan": (0.81, 0.65, 0.18, 0.18),
    "onions": (0.25, 0.83, 0.16, 0.16),
}
ALBEDO = {
    "counter": (0.10, 0.045, 0.022),
    "wall": (0.38, 0.35, 0.30),
    "hob": (0.01, 0.01, 0.01),
    "pan": (0.03, 0.028, 0.026),
    "pan_handle": (0.03, 0.028, 0.026),
    "board": (0.22, 0.11, 0.05),
    "grate": (0.03, 0.03, 0.03),
    "leaning_board": (0.22, 0.11, 0.05),
    "brass_pan": (0.3, 0.2, 0.1),
    "onions": (0.35, 0.16, 0.06),
}


def to_blender(point) -> Vector:
    x, y, z = point
    return Vector((x, -z, y))


# ---------------------------------------------------------------- geometry


def link(item):
    bpy.context.scene.collection.objects.link(item)
    return item


def make_mesh(name, vertices, faces, light_uv=None, scan_uv=None):
    """Creates a smooth mesh from quads or triangles in game coordinates."""
    vertices = np.asarray(vertices, np.float32)
    faces = np.asarray(faces, np.int32)
    vertices = np.stack([vertices[:, 0], -vertices[:, 2], vertices[:, 1]], -1)
    data = bpy.data.meshes.new(name)
    data.vertices.add(len(vertices))
    data.vertices.foreach_set("co", vertices.ravel())
    corners = faces.shape[1]
    data.loops.add(faces.size)
    data.loops.foreach_set("vertex_index", faces.ravel())
    data.polygons.add(len(faces))
    data.polygons.foreach_set("loop_start", np.arange(0, faces.size, corners, dtype=np.int32))
    data.update(calc_edges=True)
    data.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    for layer, values in (("scan", scan_uv), ("light", light_uv)):
        uv = data.uv_layers.new(name=layer)
        if values is not None:
            uv.data.foreach_set("uv", np.asarray(values, np.float32).ravel())
    return link(bpy.data.objects.new(name, data))


def grid_plane(name, corner, across, up, columns, rows, scan_scale):
    """Flat rectangle with even light coordinates and scan coordinates in scene units."""
    s, t = np.meshgrid(np.linspace(0, 1, columns + 1), np.linspace(0, 1, rows + 1))
    s, t = s.ravel(), t.ravel()
    corner, across, up = (np.asarray(v, float) for v in (corner, across, up))
    vertices = corner + s[:, None] * across + t[:, None] * up
    i = (np.arange(rows)[:, None] * (columns + 1) + np.arange(columns)).ravel()
    faces = np.stack([i, i + 1, i + columns + 2, i + columns + 1], -1)
    size = np.array([np.linalg.norm(across), np.linalg.norm(up)]) * scan_scale
    uv = np.stack([s, t], -1)
    return make_mesh(name, vertices, faces, uv[faces].reshape(-1, 2), (uv * size)[faces].reshape(-1, 2))


def fillet(points, radii, steps=7):
    """Rounds the corners of a polyline and splits long segments."""
    points = [np.array(p, float) for p in points]
    rounded = [points[0]]
    for before, corner, after, radius in zip(points[:-2], points[1:-1], points[2:], radii):
        a = corner + (before - corner) / np.linalg.norm(before - corner) * radius
        c = corner + (after - corner) / np.linalg.norm(after - corner) * radius
        for t in np.linspace(0, 1, steps):
            rounded.append((1 - t) ** 2 * a + 2 * t * (1 - t) * corner + t * t * c)
    rounded.append(points[-1])
    dense = [rounded[0]]
    for a, b in zip(rounded[:-1], rounded[1:]):
        pieces = max(1, int(np.linalg.norm(b - a) / 0.14))
        dense += [a + (b - a) * t for t in np.linspace(0, 1, pieces + 1)[1:]]
    return np.array(dense)


def pan_profile():
    """Half of the pan's section: from the middle of the floor over the rim and back below."""
    points = [(0, 0), (1.26, 0), (1.42, 0.44), (1.448, 0.478), (1.497, 0.462), (1.345, -0.06), (1.2, -0.066), (0, -0.066)]
    return fillet(points, [0.13, 0.02, 0.02, 0.022, 0.06, 0.02])


def lathe(profile, segments, bulge=None):
    angle = np.linspace(0, 2 * np.pi, segments, endpoint=False)
    radius = profile[:, 0][:, None] * np.ones(segments)
    height = profile[:, 1][:, None] * np.ones(segments)
    if bulge is not None:
        radius = radius + bulge(height, angle[None, :], radius)
    vertices = np.stack([radius * np.cos(angle), height, -radius * np.sin(angle)], -1).reshape(-1, 3)
    row = np.arange(len(profile) - 1)[:, None] * segments
    column = np.arange(segments)
    after = (column + 1) % segments
    faces = np.stack([row + column, row + column + segments, row + after + segments, row + after], -1)
    return vertices, faces.reshape(-1, 4)


def create_pan():
    """Cast-iron body. Its light coordinates are two discs: the inside and the outside."""
    profile = pan_profile()
    segments = 224

    def lips(height, angle, radius):
        rise = np.clip((height - 0.18) / 0.3, 0, 1)
        rise = rise * rise * (3 - 2 * rise)
        push = 0
        for center in (math.pi / 2 + HANDLE_ANGLE, -math.pi / 2 + HANDLE_ANGLE):
            distance = (angle - center + np.pi) % (2 * np.pi) - np.pi
            push = push + 0.075 * np.exp(-((distance / 0.15) ** 2))
        return rise * push * (radius > 1.2)

    vertices, faces = lathe(profile, segments, lips)
    vertices[:, 1] += PAN_HEIGHT
    rim = int(np.argmax(profile[:, 1]))
    length = np.r_[0, np.cumsum(np.hypot(*np.diff(profile, axis=0).T))]
    inner, outer = length / length[rim], (length[-1] - length) / (length[-1] - length[rim])
    angle = np.linspace(0, 2 * np.pi, segments, endpoint=False)
    face_row = np.arange(len(faces)) // segments
    inside = (face_row < rim)[:, None]
    row, column = faces // segments, faces % segments
    radius = np.where(inside, inner[row], outer[row]) * 0.485
    u = np.where(inside, 0.25, 0.75) + radius * np.cos(angle[column]) * 0.5
    v = 0.5 + radius * np.sin(angle[column])
    return make_mesh("pan", vertices, faces, np.stack([u, v], -1).reshape(-1, 2))


def create_handle():
    curve = bpy.data.curves.new("pan_handle", "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = 0.022
    curve.bevel_depth = 0.03
    curve.bevel_resolution = 4

    def outline(points):
        spline = curve.splines.new("BEZIER")
        spline.bezier_points.add(len(points) - 1)
        for knot, (x, y) in zip(spline.bezier_points, points):
            knot.co = (x, y, 0)
            knot.handle_left_type = knot.handle_right_type = "AUTO"
        spline.use_cyclic_u = True
        spline.resolution_u = 10

    outline([(-0.06, 0.2), (0.1, 0.13), (0.45, 0.085), (1.2, 0.12), (1.62, 0.145), (1.8, 0.0),
             (1.62, -0.145), (1.2, -0.12), (0.45, -0.085), (0.1, -0.13), (-0.06, -0.2), (-0.09, 0)])
    outline([(1.42, 0.045), (1.6, 0.06), (1.68, 0), (1.6, -0.06), (1.42, -0.045), (1.36, 0)])
    handle = link(bpy.data.objects.new("pan_handle", curve))
    handle.location = (1.47 * math.cos(HANDLE_ANGLE), 1.47 * math.sin(HANDLE_ANGLE), PAN_HEIGHT + 0.4)
    handle.rotation_euler = (0, -0.10, HANDLE_ANGLE)
    select_only(handle)
    bpy.ops.object.convert(target="MESH")
    handle = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for layer in list(handle.data.uv_layers):
        handle.data.uv_layers.remove(layer)
    unwrap(handle)
    return handle


def create_box(name, size, position, bevel, turn=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    box = bpy.context.object
    box.name = name
    box.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    modifier = box.modifiers.new("bevel", "BEVEL")
    modifier.width = bevel
    modifier.segments = 4
    box.location = to_blender(position)
    box.rotation_euler.z = turn
    bpy.ops.object.modifier_apply(modifier="bevel")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    box.data.polygons.foreach_set("use_smooth", np.ones(len(box.data.polygons), bool))
    for layer in list(box.data.uv_layers):
        box.data.uv_layers.remove(layer)
    return box


def create_grate():
    parts = []
    for i in range(6):
        angle = i * math.pi / 3 + 0.3
        x, z = math.cos(angle), -math.sin(angle)
        arm = (1.25, 0.085, 0.075)
        parts.append(create_box("arm", arm, (x, PAN_HEIGHT - 0.108, z), 0.02, angle))
        leg = (0.075, 0.4, 0.075)
        parts.append(create_box("leg", leg, (1.6 * x, PAN_HEIGHT - 0.27, 1.6 * z), 0.02, angle))
    for radius, bottom, top in ((0.5, 0.04, 0.16), (0.42, 0.16, 0.21)):
        profile = fillet([(0, top), (radius, top), (radius + 0.03, bottom)], [0.02])
        part = make_mesh("burner", *lathe(profile, 96))
        for layer in list(part.data.uv_layers):
            part.data.uv_layers.remove(layer)
        parts.append(part)
    return join("grate", parts)


def join(name, parts):
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    joined = bpy.context.object
    joined.name = name
    unwrap(joined)
    return joined


def import_model(scans, model, name, position, rotation, scale):
    """Loads a scan, places it, and lets it stand on the counter. Rotation is in Blender axes."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(scans / "models" / model / f"{model}.gltf"))
    added = [item for item in bpy.data.objects if item not in before]
    mesh = next(item for item in added if item.type == "MESH")
    matrix = Matrix.LocRotScale(to_blender(position), rotation, scale)
    mesh.data.transform(matrix @ mesh.matrix_world)
    mesh.parent = None
    mesh.matrix_world = Matrix()
    for item in added:
        if item is not mesh:
            bpy.data.objects.remove(item)
    lowest = min(vertex.co.z for vertex in mesh.data.vertices)
    mesh.data.transform(Matrix.Translation((0, 0, -lowest)))
    mesh.name = name
    layer = mesh.data.uv_layers[0]
    layer.name = "scan"
    light = mesh.data.uv_layers.new(name="light")
    uv = np.empty(len(layer.data) * 2, np.float32)
    layer.data.foreach_get("uv", uv)
    light.data.foreach_set("uv", uv)
    return mesh


def select_only(item):
    bpy.ops.object.select_all(action="DESELECT")
    item.select_set(True)
    bpy.context.view_layer.objects.active = item


def unwrap(item):
    """Gives an object a `scan` layer (unused) and a `light` layer without overlaps."""
    item.data.uv_layers.new(name="scan")
    light = item.data.uv_layers.new(name="light")
    item.data.uv_layers.active = light
    select_only(item)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.015)
    bpy.ops.object.mode_set(mode="OBJECT")


def create_kitchen(scans):
    objects = {
        "counter": grid_plane("counter", (-11, 0, 3.6), (19, 0, 0), (0, 0, WALL_Z - 3.6), 38, 16, 0.11),
        "wall": grid_plane("wall", (-11, 0, WALL_Z), (19, 0, 0), (0, 5.6, 0), 28, 11, 0.12),
        "hob": create_box("hob", (4.55, 0.05, 4.3), (0, 0.02, 0), 0.018),
        "grate": create_grate(),
        "pan": create_pan(),
        "pan_handle": create_handle(),
    }
    unwrap(objects["hob"])
    objects["board"] = import_model(
        scans, "wooden_cutting_board", "board", (-4.1, 0, 0.15), None, (7.33, 9.55, 5.85))
    lean = Matrix.Rotation(0.12, 3, "Z") @ Matrix.Rotation(math.radians(78), 3, "X") @ Matrix.Rotation(math.pi, 3, "Z")
    objects["leaning_board"] = import_model(
        scans, "wooden_cutting_board", "leaning_board", (-2.5, 0, -3.72), lean.to_quaternion(), (9.4, 9.4, 9.4))
    lean = Matrix.Rotation(0.2, 3, "Z") @ Matrix.Rotation(math.radians(80), 3, "X")
    objects["brass_pan"] = import_model(
        scans, "brass_pan_01", "brass_pan", (2.05, 0, -3.85), lean.to_quaternion(), (10, 10, 10))
    first = import_model(scans, "yellow_onion", "onion", (3.5, 0, -2.9),
                         Matrix.Rotation(0.4, 3, "Z").to_quaternion(), (10, 10, 10))
    second = import_model(scans, "yellow_onion", "onion", (4.2, 0, -3.3),
                          (Matrix.Rotation(2.0, 3, "Z") @ Matrix.Rotation(1.2, 3, "X")).to_quaternion(), (10, 10, 10))
    light = second.data.uv_layers["light"].data
    uv = np.empty(len(light) * 2, np.float32)
    light.foreach_get("uv", uv)
    light.foreach_set("uv", uv * np.tile((0.5, 1), len(light)) + np.tile((0.5, 0), len(light)))
    light = first.data.uv_layers["light"].data
    light.foreach_set("uv", uv * np.tile((0.5, 1), len(light)))
    select_only(first)
    second.select_set(True)
    bpy.ops.object.join()
    first.name = "onions"
    objects["onions"] = first
    for name, item in objects.items():
        place_in_atlas(item, ATLAS[name])
    return objects


def place_in_atlas(item, rectangle):
    x, y, width, height = rectangle
    data = item.data.uv_layers["light"].data
    uv = np.empty(len(data) * 2, np.float32)
    data.foreach_get("uv", uv)
    uv = np.clip(uv.reshape(-1, 2), 0, 1) * (width * 0.99, height * 0.99) + (x + width * 0.005, y + height * 0.005)
    data.foreach_set("uv", uv.astype(np.float32).ravel())


# ---------------------------------------------------------------- pan section


def create_pan_section(output):
    """Closes the cut pan. A texture holds the distance to the surface, for the seasoning layer."""
    profile = pan_profile()
    left, bottom, width, height = 0.0, -0.1, 1.6, 0.64
    columns, rows = 1280, 512
    px = left + (np.arange(columns) + 0.5) / columns * width
    py = bottom + (np.arange(rows) + 0.5) / rows * height
    x, y = np.meshgrid(px, py)
    distance = np.full(x.shape, 9.0)
    for a, b in zip(profile[:-1], profile[1:]):
        d = b - a
        if not d.any():
            continue
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d @ d), 0, 1)
        distance = np.minimum(distance, np.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1]))
    pixels = np.clip(distance / 0.06, 0, 1) * 255
    Image.fromarray(pixels[::-1].astype(np.uint8)).save(output / "pan-section-distance.webp", lossless=True)

    mesh = bmesh.new()
    layer = mesh.loops.layers.uv.new("scan")
    for side in (1, -1):
        corners = [mesh.verts.new((side * r, 0, PAN_HEIGHT + h)) for r, h in profile]
        edges = [mesh.edges.new((a, b)) for a, b in zip(corners, corners[1:] + corners[:1])]
        bmesh.ops.triangle_fill(mesh, use_beauty=True, use_dissolve=False, edges=edges, normal=(0, -1, 0))
    for face in mesh.faces:
        for loop in face.loops:
            r, h = abs(loop.vert.co.x), loop.vert.co.z - PAN_HEIGHT
            loop[layer].uv = ((r - left) / width, (h - bottom) / height)
    data = bpy.data.meshes.new("pan_section")
    mesh.to_mesh(data)
    return link(bpy.data.objects.new("pan_section", data))


# ---------------------------------------------------------------- light


def material(name, color, roughness=0.5, metallic=0.0, images=None, gain=1.0):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    tree = result.node_tree
    tree.nodes.clear()
    shader = tree.nodes.new("ShaderNodeBsdfPrincipled")
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(shader.outputs[0], output.inputs[0])
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if images:
        uv = tree.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "scan"
        texture = tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(images))
        boost = tree.nodes.new("ShaderNodeHueSaturation")
        boost.inputs["Value"].default_value = gain
        tree.links.new(uv.outputs[0], texture.inputs[0])
        tree.links.new(texture.outputs[0], boost.inputs["Color"])
        tree.links.new(boost.outputs[0], shader.inputs["Base Color"])
    return result


def assign(item, new_material):
    item.data.materials.clear()
    item.data.materials.append(new_material)


def create_materials(scans, objects):
    surfaces, models = scans / "surfaces", scans / "models"
    iron = material("iron", ALBEDO["pan"], 0.4)
    looks = {
        "counter": material("counter", (1, 1, 1), 0.5, images=surfaces / "wood_table_worn_diff.jpg", gain=1.7),
        "wall": material("wall", (1, 1, 1), 0.9, images=surfaces / "white_plaster_02_diff.jpg", gain=1.7),
        "hob": material("hob", ALBEDO["hob"], 0.2),
        "grate": iron,
        "pan": iron,
        "pan_handle": iron,
    }
    for name, model in (("board", "wooden_cutting_board"), ("leaning_board", "wooden_cutting_board"),
                        ("brass_pan", "brass_pan_01"), ("onions", "yellow_onion")):
        picture = models / model / "textures" / f"{model}_diff_1k.jpg"
        metallic = 1.0 if name == "brass_pan" else 0.0
        looks[name] = material(name, (1, 1, 1), 0.4, metallic, picture)
    for name, item in objects.items():
        assign(item, looks[name])
    return looks


def emissive(name, color, strength):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    tree = result.node_tree
    tree.nodes.clear()
    shader = tree.nodes.new("ShaderNodeEmission")
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    shader.inputs[0].default_value = (*color, 1)
    shader.inputs[1].default_value = strength
    tree.links.new(shader.outputs[0], output.inputs[0])
    return result


def create_lights(scans):
    """Creates the window (panes that glow), the room around the kitchen, and the sun."""
    window = []
    pane, gap = (1.24, 1.08), 0.12
    for middle_of_window, radiance in WINDOWS:
        glow = emissive("window", WINDOW_COLOR, radiance)
        center = to_blender(middle_of_window)
        forward = (to_blender(WINDOW_TARGET) - center).normalized()
        right = forward.cross(Vector((0, 0, 1))).normalized()
        up = right.cross(forward)
        for i in range(2):
            for j in range(3):
                middle = center + right * (i - 0.5) * (pane[0] + gap) + up * (j - 1) * (pane[1] + gap)
                corners = [middle + right * a * pane[0] / 2 + up * b * pane[1] / 2
                           for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                data = bpy.data.meshes.new("pane")
                data.from_pydata(corners, [], [(0, 1, 2, 3)])
                data.materials.append(glow)
                window.append(link(bpy.data.objects.new("pane", data)))

    world = bpy.data.worlds.new("room")
    bpy.context.scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    background = next(node for node in tree.nodes if node.type == "BACKGROUND")
    background.inputs[1].default_value = ROOM_STRENGTH
    picture = tree.nodes.new("ShaderNodeTexEnvironment")
    picture.image = bpy.data.images.load(str(scans / "hdri" / "artist_workshop.hdr"))
    coordinates = tree.nodes.new("ShaderNodeTexCoord")
    mapping = tree.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0, 0, ROOM_TURN)
    tree.links.new(coordinates.outputs["Generated"], mapping.inputs[0])
    tree.links.new(mapping.outputs[0], picture.inputs[0])
    tree.links.new(picture.outputs[0], background.inputs[0])

    lamp = bpy.data.lights.new("sun", "SUN")
    lamp.energy, lamp.angle, lamp.color = SUN_STRENGTH, 0.012, SUN_COLOR
    sun = link(bpy.data.objects.new("sun", lamp))
    sun.rotation_euler = (-to_blender(SUN_DIRECTION)).to_track_quat("-Z", "Y").to_euler()
    return window, background, sun


def create_window_frame():
    """Bars and shutters that shape the sun."""
    direction = Vector(SUN_DIRECTION).normalized()
    side = Vector((0, 1, 0)).cross(direction).normalized()
    up = direction.cross(side)
    origin = Vector(WINDOW_TARGET) + direction * 7.5
    dark = material("frame", (0.15, 0.13, 0.11), 0.6)
    shutter, pitch = 9.0, SUN_PANE + SUN_BAR
    width, height = SUN_COLUMNS * pitch + SUN_BAR, SUN_ROWS * pitch + SUN_BAR
    middle_x, middle_y = SUN_WINDOW_MIDDLE
    pieces = [((i - SUN_COLUMNS / 2) * pitch, 0, SUN_BAR, height) for i in range(SUN_COLUMNS + 1)]
    pieces += [(0, (j - SUN_ROWS / 2) * pitch, width, SUN_BAR) for j in range(SUN_ROWS + 1)]
    pieces += [(s * (width + shutter) / 2, 0, shutter, height + 2 * shutter) for s in (-1, 1)]
    pieces += [(0, s * (height + shutter) / 2, width, shutter) for s in (-1, 1)]
    for x, y, w, h in pieces:
        middle = origin + side * (x + middle_x) + up * (y + middle_y)
        corners = [to_blender(middle + side * a * w / 2 + up * b * h / 2)
                   for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        data = bpy.data.meshes.new("frame")
        data.from_pydata(corners, [], [(0, 1, 2, 3)])
        data.materials.append(dark)
        piece = link(bpy.data.objects.new("frame", data))
        piece.visible_camera = piece.visible_glossy = piece.visible_diffuse = False


def bake_light(objects, window, background, sun, output, size, samples):
    """Bakes the window, the room, and the light that the sun bounces, without the sun itself."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    images = []
    for name in ("still", "bounce"):
        image = bpy.data.images.new(name, size, size, float_buffer=True, alpha=False)
        image.colorspace_settings.name = "Non-Color"
        images.append(image)
    for image, has_sun in zip(images, (False, True)):
        sun.hide_render = not has_sun
        for piece in window:
            piece.hide_render = has_sun
        background.inputs[1].default_value = 0 if has_sun else ROOM_STRENGTH
        for name, item in objects.items():
            started = time.time()
            original = item.data.materials[0]
            target = material("bake", ALBEDO[name], 1.0)
            node = target.node_tree.nodes.new("ShaderNodeTexImage")
            node.image = image
            target.node_tree.nodes.active = node
            assign(item, target)
            item.data.uv_layers.active = item.data.uv_layers["light"]
            select_only(item)
            parts = {"INDIRECT"} if has_sun else {"DIRECT", "INDIRECT"}
            bpy.ops.object.bake(type="DIFFUSE", pass_filter=parts, margin=max(2, size // 256), use_clear=False)
            assign(item, original)
            print("baked", image.name, name, round(time.time() - started, 1), "s", flush=True)
    background.inputs[1].default_value = ROOM_STRENGTH
    for piece in window:
        piece.hide_render = False
    sun.hide_render = False

    light = sum(read_pixels(image) for image in images)
    np.save(output.parent / "light.npy", light)
    print("light range", light.max(), np.percentile(light, 99.5))
    save_light_map(light, output)


def save_light_map(light, output):
    size = len(light)
    smooth = light.copy()
    for x, y, width, height in ATLAS.values():
        area = np.s_[int(y * size) : int((y + height) * size), int(x * size) : int((x + width) * size)]
        smooth[area] = soften(light[area], size / 2048 * 1.6)
    linear = np.clip(smooth / LIGHT_MAP_RANGE, 0, 1)
    encoded = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055)
    Image.fromarray((encoded[::-1] * 255 + 0.5).astype(np.uint8)).save(output / "light.webp", quality=92, method=6)


def soften(pixels, sigma):
    """Gaussian blur that ignores empty pixels, to remove the sampling noise."""
    radius = max(1, int(sigma * 2.5))
    kernel = np.exp(-0.5 * (np.arange(-radius, radius + 1) / sigma) ** 2)
    weight = (pixels.sum(-1, keepdims=True) > 0).astype(float)
    total = pixels * weight
    for axis in (0, 1):
        total = np.apply_along_axis(np.convolve, axis, total, kernel, "same")
        weight = np.apply_along_axis(np.convolve, axis, weight, kernel, "same")
    return total / np.maximum(weight, 1e-6)


def read_pixels(image):
    pixels = np.empty(image.size[0] * image.size[1] * 4, np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(image.size[1], image.size[0], 4)[..., :3]


def render_surroundings(objects, output, samples):
    """Renders what the pan sees in every direction, for the reflections."""
    scene = bpy.context.scene
    camera = bpy.data.cameras.new("panorama")
    camera.type = "PANO"
    camera.panorama_type = "EQUIRECTANGULAR"
    holder = link(bpy.data.objects.new("panorama", camera))
    holder.location = to_blender((0, PAN_HEIGHT + 0.6, 0))
    holder.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    hidden = [objects["pan"], objects["pan_handle"]]
    for item in hidden:
        item.hide_render = True
    scene.camera = holder
    scene.render.resolution_x, scene.render.resolution_y = 1024, 512
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = "HDR"
    scene.render.filepath = str(output / "surroundings.hdr")
    bpy.ops.render.render(write_still=True)
    for item in hidden:
        item.hide_render = False


# ---------------------------------------------------------------- output


def convert_scans(scans, output):
    surfaces, models = scans / "surfaces", scans / "models"
    pictures = {
        "counter-color": (surfaces / "wood_table_worn_diff.jpg", 2048, 84),
        "counter-roughness": (surfaces / "wood_table_worn_rough.jpg", 1024, 80),
        "counter-normal": (surfaces / "wood_table_worn_nor.jpg", 2048, 86),
        "wall-color": (surfaces / "white_plaster_02_diff.jpg", 1024, 80),
        "wall-normal": (surfaces / "white_plaster_02_nor.jpg", 1024, 84),
    }
    for name, model, size in (("board", "wooden_cutting_board", 1024), ("brass", "brass_pan_01", 1024), ("onion", "yellow_onion", 512)):
        folder = models / model / "textures"
        pictures[f"{name}-color"] = (folder / f"{model}_diff_1k.jpg", size, 86)
        pictures[f"{name}-surface"] = (folder / f"{model}_arm_1k.jpg", size // 2, 80)
        pictures[f"{name}-normal"] = (folder / f"{model}_nor_gl_1k.jpg", size, 86)
    for name, (source, size, quality) in pictures.items():
        Image.open(source).convert("RGB").resize((size, size), Image.LANCZOS).save(
            output / f"{name}.webp", quality=quality, method=6)


def export_geometry(objects, output):
    bpy.ops.object.select_all(action="DESELECT")
    for item in objects:
        item.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(output / "kitchen.glb"), export_format="GLB", use_selection=True, export_yup=True,
        export_materials="NONE", export_texcoords=True, export_normals=True, export_animations=False)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("scans", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--samples", type=int, default=96)
    parser.add_argument("--atlas", type=int, default=2048)
    parser.add_argument("--only", choices=("geometry", "surroundings", "light", "scans"))
    options = parser.parse_args()
    output = options.output
    output.mkdir(parents=True, exist_ok=True)

    def wants(step):
        return options.only in (None, step)

    if wants("scans"):
        convert_scans(options.scans, output)
    if options.only == "scans":
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("cycles", default_set=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
    scene.cycles.sample_clamp_indirect = 4
    objects = create_kitchen(options.scans)
    section = create_pan_section(output)
    if wants("geometry"):
        export_geometry([*objects.values(), section], output)
    bpy.data.objects.remove(section)
    create_materials(options.scans, objects)
    window, background, sun = create_lights(options.scans)
    create_window_frame()
    if wants("surroundings"):
        render_surroundings(objects, output, options.samples)
    if wants("light"):
        bake_light(objects, window, background, sun, output, options.atlas, options.samples)


if __name__ == "__main__":
    main()
