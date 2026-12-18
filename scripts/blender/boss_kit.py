import math
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

MATERIAL_SPECS = {
    "BossBronzeDark": {
        "base": (0.082, 0.096, 0.118, 1.0),
        "metallic": 0.88,
        "roughness": 0.40,
        "emission": (0.0, 0.0, 0.0, 1.0),
        "emission_strength": 0.0,
    },
    "BossBronzeGilt": {
        "base": (0.78, 0.57, 0.24, 1.0),
        "metallic": 0.93,
        "roughness": 0.26,
        "emission": (0.12, 0.07, 0.02, 1.0),
        "emission_strength": 0.25,
    },
    "BossStoneRuins": {
        "base": (0.055, 0.068, 0.092, 1.0),
        "metallic": 0.12,
        "roughness": 0.84,
        "emission": (0.0, 0.0, 0.0, 1.0),
        "emission_strength": 0.0,
    },
    "BossCoreGlow": {
        "base": (1.0, 0.68, 0.22, 1.0),
        "metallic": 0.0,
        "roughness": 0.15,
        "emission": (1.0, 0.56, 0.14, 1.0),
        "emission_strength": 8.5,
    },
    "BossRuneGlow": {
        "base": (0.32, 0.95, 0.82, 1.0),
        "metallic": 0.0,
        "roughness": 0.20,
        "emission": (0.24, 0.92, 0.78, 1.0),
        "emission_strength": 5.2,
    },
}


def init_clean_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def build_materials():
    mats = {}
    for name, spec in MATERIAL_SPECS.items():
        mat = bpy.data.materials.new(name=name)
        if not mat.node_tree:
            mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf is None:
            bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = spec["base"]
        bsdf.inputs["Metallic"].default_value = spec["metallic"]
        bsdf.inputs["Roughness"].default_value = spec["roughness"]
        bsdf.inputs["Emission Color"].default_value = spec["emission"]
        bsdf.inputs["Emission Strength"].default_value = spec["emission_strength"]
        mats[name] = mat
    return mats


def make_pivot(name, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.25
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rotation, "XYZ")
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def mesh_from_bmesh(
    name,
    bm,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    bevel_width=0.0,
    bevel_segments=2,
):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel_width > 0.0 and len(bm.edges) > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            segments=bevel_segments,
            profile=0.55,
            affect="EDGES",
            clamp_overlap=True,
        )
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = False

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rotation, "XYZ")
    if mat is not None:
        mesh.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def loft_sections(
    name,
    sections,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    cap_ends=True,
    closed_ring=True,
    bevel_width=0.0,
):
    """Loft a list of cross-section point rings (each ring has identical vertex count)."""
    bm = bmesh.new()
    rings = []
    for ring_pts in sections:
        ring = [bm.verts.new(Vector(p)) for p in ring_pts]
        rings.append(ring)

    n_rings = len(rings)
    n_pts = len(rings[0])
    for r in range(n_rings - 1):
        a = rings[r]
        b = rings[r + 1]
        limit = n_pts if closed_ring else n_pts - 1
        for i in range(limit):
            j = (i + 1) % n_pts
            try:
                bm.faces.new((a[i], a[j], b[j], b[i]))
            except ValueError:
                pass

    if cap_ends and closed_ring and n_pts >= 3:
        try:
            bm.faces.new(list(reversed(rings[0])))
            bm.faces.new(rings[-1])
        except ValueError:
            pass

    return mesh_from_bmesh(
        name, bm, mat, parent=parent, location=location, rotation=rotation, bevel_width=bevel_width
    )


def add_box_plate(
    name,
    size,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    taper=(1.0, 1.0),
    bevel_width=0.02,
):
    """Create a tapered beveled armor slab centered at local origin."""
    sx, sy, sz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    tx, ty = taper
    bot = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz)]
    top = [(-sx * tx, -sy * ty, sz), (sx * tx, -sy * ty, sz), (sx * tx, sy * ty, sz), (-sx * tx, sy * ty, sz)]
    return loft_sections(
        name,
        [bot, top],
        mat,
        parent=parent,
        location=location,
        rotation=rotation,
        cap_ends=True,
        closed_ring=True,
        bevel_width=bevel_width,
    )


def add_ruin_shard(
    name,
    radius,
    height,
    sides,
    seed,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
):
    """Create a jagged floating ancient basalt/bronze monolith shard."""
    def jitter(i, k):
        return 0.76 + 0.36 * (0.5 + 0.5 * math.sin(seed * 17.3 + i * 2.7 + k * 4.1))

    levels = [
        (-height * 0.5, 0.14),
        (-height * 0.22, 0.82),
        (height * 0.16, 1.0),
        (height * 0.5, 0.24),
    ]
    sections = []
    for k, (z, scale) in enumerate(levels):
        ring = []
        for i in range(sides):
            ang = (2.0 * math.pi * i) / sides + 0.08 * math.sin(seed + k)
            r = radius * scale * jitter(i, k)
            ring.append((r * math.cos(ang), r * math.sin(ang), z))
        sections.append(ring)

    return loft_sections(
        name,
        sections,
        mat,
        parent=parent,
        location=location,
        rotation=rotation,
        cap_ends=True,
        closed_ring=True,
        bevel_width=0.012,
    )


def finish_bmesh(
    name,
    bm,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    bevel_width=0.0,
    angle_deg=32.0,
    bevel_segments=1,
):
    """Recalculate normals, bevel only sharp architectural creases, and emit a Blender mesh."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel_width > 0.0 and len(bm.edges) > 0:
        thresh = math.radians(angle_deg)
        sharp_edges = [
            e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > thresh
        ]
        if sharp_edges:
            bmesh.ops.bevel(
                bm,
                geom=sharp_edges,
                offset=bevel_width,
                segments=bevel_segments,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_from_bmesh(
        name,
        bm,
        mat,
        parent=parent,
        location=location,
        rotation=rotation,
        bevel_width=0.0,
    )


def append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=None, closed_loop=False):
    """Append a lofted multi-station surface into an existing bmesh (welding rings[-1] -> rings[0] when closed_loop=True)."""
    rings = []
    for ring_pts in sections:
        ring = []
        for p in ring_pts:
            v = Vector(p)
            if xform is not None:
                v = xform @ v
            ring.append(bm.verts.new(v))
        rings.append(ring)

    n_rings = len(rings)
    n_pts = len(rings[0])
    ring_steps = n_rings if closed_loop else n_rings - 1
    for r in range(ring_steps):
        a = rings[r]
        b = rings[(r + 1) % n_rings]
        limit = n_pts if closed_ring else n_pts - 1
        for i in range(limit):
            j = (i + 1) % n_pts
            try:
                bm.faces.new((a[i], a[j], b[j], b[i]))
            except ValueError:
                pass

    if cap_ends and not closed_loop and closed_ring and n_pts >= 3:
        try:
            bm.faces.new(list(reversed(rings[0])))
        except ValueError:
            pass
        try:
            bm.faces.new(rings[-1])
        except ValueError:
            pass
    return rings


def append_box(bm, size, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0), taper=(1.0, 1.0)):
    """Append a tapered box plate into an existing bmesh."""
    sx, sy, sz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    tx, ty = taper
    bot = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz)]
    top = [
        (-sx * tx, -sy * ty, sz),
        (sx * tx, -sy * ty, sz),
        (sx * tx, sy * ty, sz),
        (-sx * tx, sy * ty, sz),
    ]
    xform = Matrix.Translation(Vector(location)) @ Euler(rotation, "XYZ").to_matrix().to_4x4()
    append_loft(bm, [bot, top], cap_ends=True, closed_ring=True, xform=xform)


def append_tube_curve(bm, points, radii, sides=8, cap_ends=True, xform=None, closed_loop=False):
    """Loft a smooth parallel-transport faceted tube along a 3D point curve into an existing bmesh."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    tangents = []
    for i in range(n):
        if closed_loop:
            t = pts[(i + 1) % n] - pts[(i - 1) % n]
        elif i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-6:
            t = Vector((0.0, 0.0, 1.0))
        else:
            t.normalize()
        tangents.append(t)

    t0 = tangents[0]
    ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    normal = t0.cross(ref).normalized()
    binormal = t0.cross(normal).normalized()

    sections = []
    for i in range(n):
        if i > 0:
            rot_q = tangents[i - 1].rotation_difference(tangents[i])
            normal = (rot_q @ normal).normalized()
            binormal = tangents[i].cross(normal).normalized()

        rad = radii[i]
        rx, ry = rad if isinstance(rad, (tuple, list)) else (rad, rad)
        ring = []
        for k in range(sides):
            a = (2.0 * math.pi * k) / sides
            p = pts[i] + normal * (rx * math.cos(a)) + binormal * (ry * math.sin(a))
            ring.append(p)
        sections.append(ring)

    append_loft(
        bm,
        sections,
        cap_ends=cap_ends and not closed_loop,
        closed_ring=True,
        xform=xform,
        closed_loop=closed_loop,
    )


def append_blade_arc(bm, inner_pts, outer_pts, thicknesses, xform=None, mid_bias=0.36):
    """Loft a 6-sided diamond/beveled blade profile between curved inner spine and outer cutting edge."""
    n = len(inner_pts)
    sections = []
    for i in range(n):
        p_in = Vector(inner_pts[i])
        p_out = Vector(outer_pts[i])
        chord = p_out - p_in
        if i == 0:
            tan = (Vector(inner_pts[1]) + Vector(outer_pts[1]) - p_in - p_out) * 0.5
        elif i == n - 1:
            tan = (p_in + p_out - Vector(inner_pts[-2]) - Vector(outer_pts[-2])) * 0.5
        else:
            tan = (
                Vector(inner_pts[i + 1])
                + Vector(outer_pts[i + 1])
                - Vector(inner_pts[i - 1])
                - Vector(outer_pts[i - 1])
            ) * 0.5
        side_n = chord.cross(tan)
        if side_n.length < 1e-6:
            side_n = Vector((0.0, 1.0, 0.0))
        else:
            side_n.normalize()

        t = thicknesses[i]
        p_mid = p_in.lerp(p_out, mid_bias)
        sections.append([
            p_in + side_n * (t * 0.45),
            p_mid + side_n * t,
            p_out + side_n * (t * 0.14),
            p_out - side_n * (t * 0.14),
            p_mid - side_n * t,
            p_in - side_n * (t * 0.45),
        ])
    append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=xform)


def append_ruin_shard(bm, radius, height, sides, seed, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)):
    """Append a jagged floating ancient basalt/bronze monolith shard into an existing bmesh."""
    def jitter(i, k):
        return 0.78 + 0.34 * (0.5 + 0.5 * math.sin(seed * 17.3 + i * 2.7 + k * 4.1))

    levels = [
        (-height * 0.50, 0.08),
        (-height * 0.20, 0.80),
        (height * 0.18, 1.00),
        (height * 0.50, 0.16),
    ]
    sections = []
    for k, (z, scale) in enumerate(levels):
        ring = []
        for i in range(sides):
            ang = (2.0 * math.pi * i) / sides + 0.08 * math.sin(seed + k)
            r = radius * scale * jitter(i, k)
            ring.append((r * math.cos(ang), r * math.sin(ang), z))
        sections.append(ring)

    xform = Matrix.Translation(Vector(location)) @ Euler(rotation, "XYZ").to_matrix().to_4x4()
    append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=xform)
