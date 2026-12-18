import json
import math
import os
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import boss_kit as kit
import boss_anatomy as anat
import boss_arsenal as ars

REQUIRED_NODES = [
    "BossRoot",
    "TorsoCore",
    "FurnaceHeart",
    "HeadCrown",
    "HaloOuter",
    "HaloInner",
    "ArmUpperL",
    "ArmUpperR",
    "ArmLowerL",
    "ArmLowerR",
    "ForearmUpperL",
    "ForearmUpperR",
    "ForearmLowerL",
    "ForearmLowerR",
    "SpineLower",
    "WeaponHalberd",
    "WeaponGe",
    "StarSeal",
]


def parse_cli_args():
    argv = sys.argv
    extra = argv[argv.index("--") + 1 :] if "--" in argv else []
    out_glb = extra[0] if len(extra) > 0 else "public/models/boss-sentinel.glb"
    out_blend = extra[1] if len(extra) > 1 else "art-src/boss/bronze-sentinel.blend"
    render_dir = extra[2] if len(extra) > 2 else "art-src/boss/renders"
    return os.path.abspath(out_glb), os.path.abspath(out_blend), os.path.abspath(render_dir)


def audit_hierarchy_and_geometry():
    for name in REQUIRED_NODES:
        if bpy.data.objects.get(name) is None:
            raise RuntimeError(f"Missing required pivot node: {name}")

    tri_count = 0
    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))

    bpy.context.view_layer.update()
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        tri_count += len(mesh.loop_triangles)
        for v in mesh.vertices:
            world = obj.matrix_world @ v.co
            if not all(math.isfinite(c) for c in world):
                raise RuntimeError(f"Non-finite vertex in {obj.name}")
            min_v.x = min(min_v.x, world.x)
            min_v.y = min(min_v.y, world.y)
            min_v.z = min(min_v.z, world.z)
            max_v.x = max(max_v.x, world.x)
            max_v.y = max(max_v.y, world.y)
            max_v.z = max(max_v.z, world.z)

    if not (8000 <= tri_count <= 55000):
        raise RuntimeError(f"Triangle count {tri_count} outside target budget [8000, 55000]")

    size = max_v - min_v
    return {
        "triangles": tri_count,
        "mesh_objects": sum(1 for o in bpy.data.objects if o.type == "MESH"),
        "bounds_size": [round(size.x, 3), round(size.y, 3), round(size.z, 3)],
    }


def apply_hard_surface_normals():
    """Enable face-area weighted smooth normals on beveled meshes for crisp bronze highlights and compact glTF export."""
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        for poly in obj.data.polygons:
            poly.use_smooth = True
        mod = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        mod.mode = "FACE_AREA"
        mod.weight = 50
        mod.keep_sharp = False


def bake_contact_shadows():
    """Add short-range occlusion within each rigid part, so shadows follow posed limbs."""
    from mathutils.bvhtree import BVHTree
    groups = {}
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            groups.setdefault(obj.parent, []).append(obj)
    # Cosine-weighted golden-angle spiral. Model vertices are in pivot space.
    samples = []
    for i in range(18):
        radius = math.sqrt((i + .5) / 18)
        theta = 2.399963 * i
        samples.append(Vector((radius * math.cos(theta), radius * math.sin(theta),
                               math.sqrt(1 - radius * radius))))
    for objects in groups.values():
        coords, faces = [], []
        for obj in objects:
            offset = len(coords)
            coords.extend(obj.matrix_local @ v.co for v in obj.data.vertices)
            faces.extend(tuple(offset + i for i in face.vertices) for face in obj.data.polygons)
        tree = BVHTree.FromPolygons(coords, faces)
        for obj in objects:
            if obj.active_material.name in kit.EMISSIVE_MATERIALS:
                continue
            attr = obj.data.color_attributes.active_color
            normal_matrix = obj.matrix_local.to_3x3().inverted().transposed()
            for v in obj.data.vertices:
                normal = (normal_matrix @ v.normal).normalized()
                if normal.length_squared < 1e-8:
                    continue
                basis = normal.to_track_quat("Z", "Y")
                start = obj.matrix_local @ v.co + normal * .004
                hits = 0
                for ray in samples:
                    dist = tree.ray_cast(start, basis @ ray, .24)[3]
                    if dist is not None:
                        hits += 1 - dist / .24
                shade = 1 - .72 * hits / len(samples)
                color = attr.data[v.index]
                r, g, b, _ = color.color
                color.color = (r * shade, g * shade, b * shade, 1)


def render_studio_previews(scene, render_dir):
    os.makedirs(render_dir, exist_ok=True)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 960
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("BossStudioWorld")
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.015, 0.032, 0.058, 1.0)
        bg.inputs[1].default_value = 1.35

    lights = []
    specs = [
        ("KeyWarm", "AREA", (5.4, -7.4, 5.8), (540.0, (1.0, 0.88, 0.68)), 4.6),
        ("FillCool", "AREA", (-6.2, -6.0, 2.4), (310.0, (0.50, 0.80, 1.0)), 5.2),
        ("RimCyan", "AREA", (-4.8, 5.6, 4.6), (560.0, (0.28, 0.92, 1.0)), 4.8),
        ("TopEdgeRim", "AREA", (3.8, 4.8, 6.2), (340.0, (1.0, 0.78, 0.48)), 4.0),
        ("CoreFill", "POINT", (0.0, -2.4, 0.95), (120.0, (1.0, 0.56, 0.18)), 0.45),
    ]
    target = bpy.data.objects.get("TorsoCore")
    for lname, ltype, loc, (energy, color), lsize in specs:
        ldata = bpy.data.lights.new(lname, type=ltype)
        ldata.energy = energy
        ldata.color = color
        if ltype == "AREA":
            ldata.size = lsize
        else:
            ldata.shadow_soft_size = lsize
        lobj = bpy.data.objects.new(lname, ldata)
        lobj.location = Vector(loc)
        scene.collection.objects.link(lobj)
        if ltype != "POINT":
            track = lobj.constraints.new(type="TRACK_TO")
            track.target = target
            track.track_axis = "TRACK_NEGATIVE_Z"
            track.up_axis = "UP_Y"
        lights.append(lobj)

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_data.lens = 38
    cam = bpy.data.objects.new("StudioCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    aim = kit.make_pivot("_StudioAim", location=(0.0, 0.0, 1.06))
    cam_track = cam.constraints.new(type="TRACK_TO")
    cam_track.target = aim
    cam_track.track_axis = "TRACK_NEGATIVE_Z"
    cam_track.up_axis = "UP_Y"

    views = [
        ("front.png", (0.0, -11.2, 1.35)),
        ("three_quarter.png", (6.6, -9.0, 2.35)),
        ("low_hero.png", (-3.6, -8.4, -0.75)),
    ]
    for filename, pos in views:
        cam.location = Vector(pos)
        bpy.context.view_layer.update()
        scene.render.filepath = os.path.join(render_dir, filename)
        bpy.ops.render.render(write_still=True)

    # Remove studio helper objects before saving clean game asset if needed
    for helper in [cam, aim, *lights]:
        bpy.data.objects.remove(helper, do_unlink=True)


def main():
    out_glb, out_blend, render_dir = parse_cli_args()
    scene = kit.init_clean_scene()
    mats = kit.build_materials()

    root = kit.make_pivot("BossRoot", location=(0.0, 0.0, 0.0))
    torso, _ = anat.build_torso_and_heart(root, mats)
    anat.build_head_crown(torso, mats)
    ars.build_halos(root, mats)
    ars.build_four_arms_and_weapons(torso, mats)

    apply_hard_surface_normals()
    stats = audit_hierarchy_and_geometry()
    bake_contact_shadows()

    # Export clean runtime GLB (no studio lights/cameras)
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=False,
        export_vertex_color="ACTIVE",
        export_cameras=False,
        export_lights=False,
    )

    # Save editable .blend and render 3 studio beauty shots
    os.makedirs(os.path.dirname(out_blend), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
    render_studio_previews(scene, render_dir)

    print("BOSS_BUILD_STATS:" + json.dumps(stats))


if __name__ == "__main__":
    main()
