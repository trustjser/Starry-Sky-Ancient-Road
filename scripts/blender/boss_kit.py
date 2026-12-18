import math
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

MATERIAL_SPECS = {
    "BossBronzeDark": {
        "base": (0.105, 0.095, 0.088, 1.0),
        "metallic": 0.64,
        "roughness": 0.46,
        "emission": (0.0, 0.0, 0.0, 1.0),
        "emission_strength": 0.0,
    },
    "BossBronzeGilt": {
        "base": (0.80, 0.56, 0.22, 1.0),
        "metallic": 0.76,
        "roughness": 0.30,
        "emission": (0.09, 0.05, 0.015, 1.0),
        "emission_strength": 0.18,
    },
    "BossStoneRuins": {
        "base": (0.052, 0.058, 0.072, 1.0),
        "metallic": 0.10,
        "roughness": 0.88,
        "emission": (0.0, 0.0, 0.0, 1.0),
        "emission_strength": 0.0,
    },
    "BossCoreGlow": {
        "base": (1.0, 0.58, 0.14, 1.0),
        "metallic": 0.0,
        "roughness": 0.18,
        "emission": (1.0, 0.46, 0.09, 1.0),
        "emission_strength": 6.8,
    },
    "BossRuneGlow": {
        "base": (0.24, 0.86, 0.76, 1.0),
        "metallic": 0.0,
        "roughness": 0.22,
        "emission": (0.20, 0.84, 0.74, 1.0),
        "emission_strength": 4.2,
    },
}

EMISSIVE_MATERIALS = {"BossCoreGlow", "BossRuneGlow"}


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


def _assign_seamless_uvs(bm, uv_scale=0.65):
    """Assign smooth cylindrical/triplanar-free continuous UVs per vertex (zero UV seam vertex splitting)."""
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            u = (co.x * 0.84 + co.y * 0.42 + co.z * 0.14) * uv_scale
            v = (co.z * 0.92 + co.y * 0.62 - co.x * 0.18) * uv_scale
            loop[uv_layer].uv = (u, v)


def _bake_sculpt_ao(bm, mat_name):
    """Bake per-vertex cavity AO + convex bronze ridge wear into BYTE_COLOR on POINT domain."""
    is_emissive = mat_name in EMISSIVE_MATERIALS
    is_gilt = mat_name == "BossBronzeGilt"
    is_stone = mat_name == "BossStoneRuins"

    bm.verts.ensure_lookup_table()
    bm.normal_update()

    vert_colors = []
    for v in bm.verts:
        if is_emissive:
            vert_colors.append((1.0, 1.0, 1.0, 1.0))
            continue

        # Curvature / cavity estimate from connected edges & face dihedral convexity
        convex_sum = 0.0
        concave_sum = 0.0
        edge_count = 0
        for e in v.link_edges:
            if len(e.link_faces) == 2:
                f0, f1 = e.link_faces[0], e.link_faces[1]
                ang = e.calc_face_angle(0.0)
                if ang > 0.10:
                    # Check whether edge is convex or concave using face centers
                    d_vec = f1.calc_center_median() - f0.calc_center_median()
                    if d_vec.dot(f0.normal) < 0.0:
                        convex_sum += min(1.6, ang)
                    else:
                        concave_sum += min(1.6, ang)
                edge_count += 1

        ridge = min(1.0, convex_sum / max(1.0, edge_count * 0.72))
        cavity = min(1.0, concave_sum / max(1.0, edge_count * 0.65))

        # Directional skylight / underside shading & ancient casting wear
        nz = v.normal.z
        underside = max(0.0, -nz)
        top_catch = max(0.0, nz)
        micro = 0.5 + 0.5 * math.sin(v.co.x * 19.3 + v.co.y * 13.7 + v.co.z * 11.1)

        if is_stone:
            val = 0.62 + 0.30 * ridge - 0.28 * cavity - 0.16 * underside + 0.10 * micro
            r = max(0.24, min(1.0, val * 0.90))
            g = max(0.26, min(1.0, val * 0.95))
            b = max(0.30, min(1.0, val * 1.05))
        elif is_gilt:
            # Deep burnished crevices, gleaming pale-gold convex bevel edges
            val = 0.74 + 0.26 * ridge - 0.34 * cavity - 0.16 * underside + 0.07 * top_catch
            r = max(0.34, min(1.0, val * 1.04))
            g = max(0.28, min(1.0, val * 0.96 + 0.06 * ridge))
            b = max(0.18, min(1.0, val * 0.80 + 0.10 * ridge))
        else:
            # Ancient Shang-Zhou blackened bronze: dark coal crevices + verdigris tint + warm worn ridges
            val = 0.66 + 0.34 * ridge - 0.38 * cavity - 0.18 * underside + 0.08 * top_catch + 0.05 * micro
            verdigris = min(1.0, cavity * 0.85 + (1.0 - ridge) * 0.25 * micro)
            r = max(0.20, min(1.0, val * (1.02 + 0.14 * ridge - 0.24 * verdigris)))
            g = max(0.22, min(1.0, val * (0.98 + 0.06 * ridge + 0.04 * verdigris)))
            b = max(0.22, min(1.0, val * (0.92 - 0.06 * ridge + 0.10 * verdigris)))

        vert_colors.append((r, g, b, 1.0))
    return vert_colors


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

    mat_name = mat.name if mat is not None else ""
    vert_colors = _bake_sculpt_ao(bm, mat_name)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    # Compact BYTE_COLOR on POINT domain -> exports as uint8 COLOR_0 without vertex splits
    col_attr = mesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="POINT")
    for idx, rgba in enumerate(vert_colors):
        if idx < len(col_attr.data):
            col_attr.data[idx].color = rgba
    mesh.color_attributes.active_color = col_attr
    mesh.color_attributes.render_color_index = 0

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
    bm = bmesh.new()
    append_loft(bm, sections, cap_ends=cap_ends, closed_ring=closed_ring)
    return mesh_from_bmesh(
        name, bm, mat, parent=parent, location=location, rotation=rotation, bevel_width=bevel_width
    )


def finish_bmesh(
    name,
    bm,
    mat,
    parent=None,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    bevel_width=0.0,
    angle_deg=34.0,
    bevel_segments=1,
):
    """Recalculate normals, bevel only sharp architectural creases, and emit a UV+AO Blender mesh."""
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
    """Append a lofted multi-station surface into an existing bmesh."""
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


def append_tube_curve(
    bm,
    points,
    radii,
    sides=8,
    cap_ends=True,
    xform=None,
    closed_loop=False,
    flute_amp=0.0,
    flute_freq=4,
    phase=0.0,
):
    """Loft a parallel-transport faceted or fluted bronze tube along a 3D curve."""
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
            a = (2.0 * math.pi * k) / sides + phase
            flute = 1.0 + flute_amp * math.cos(flute_freq * a) if flute_amp != 0.0 else 1.0
            p = pts[i] + normal * (rx * flute * math.cos(a)) + binormal * (ry * flute * math.sin(a))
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
            p_out + side_n * (t * 0.12),
            p_out - side_n * (t * 0.12),
            p_mid - side_n * t,
            p_in - side_n * (t * 0.45),
        ])
    append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=xform)


def append_ruin_shard(
    bm,
    radius,
    height,
    sides,
    seed,
    location=(0.0, 0.0, 0.0),
    rotation=(0.0, 0.0, 0.0),
    sharp_base=True,
):
    """Append a slender, razor-chiseled ancient basalt/bronze monolithic spire."""
    def jitter(i, k):
        return 0.72 + 0.42 * (0.5 + 0.5 * math.sin(seed * 17.3 + i * 3.1 + k * 4.7))

    levels = [
        (-height * 0.54, 0.05 if sharp_base else 0.22),
        (-height * 0.24, 0.62),
        (height * 0.14, 1.00),
        (height * 0.38, 0.78),
        (height * 0.50, 0.14),
    ]
    sections = []
    for k, (z, scale) in enumerate(levels):
        ring = []
        for i in range(sides):
            ang = (2.0 * math.pi * i) / sides + 0.11 * math.sin(seed + k * 1.4)
            r = radius * scale * jitter(i, k)
            # Anisotropic faceted slab look (not plump gems)
            ring.append((r * 1.15 * math.cos(ang), r * 0.76 * math.sin(ang), z))
        sections.append(ring)

    xform = Matrix.Translation(Vector(location)) @ Euler(rotation, "XYZ").to_matrix().to_4x4()
    append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=xform)


def append_chain_strand(bm, start, end, links=5, link_w=0.068, wire_r=0.017, sag=0.08):
    """Build a hanging forged ancient bronze chain with alternating 90-degree stadium links."""
    p0, p1 = Vector(start), Vector(end)
    delta = p1 - p0
    total_len = delta.length
    if total_len < 1e-4 or links < 1:
        return
    axis = delta.normalized()
    ref = Vector((0.0, 1.0, 0.0)) if abs(axis.y) < 0.85 else Vector((1.0, 0.0, 0.0))
    u_vec = axis.cross(ref).normalized()
    v_vec = axis.cross(u_vec).normalized()

    step = total_len / links
    link_half_l = step * 0.68
    for idx in range(links):
        t = (idx + 0.5) / links
        center = p0.lerp(p1, t) + Vector((0.0, sag * math.sin(math.pi * t), 0.0))
        side_v = u_vec if idx % 2 == 0 else v_vec
        # Compact 6-point hexagonal link loop keeps GLB lightweight while reading sharply
        ring_pts = []
        for k in range(6):
            a = (2.0 * math.pi * k) / 6.0
            along = math.cos(a) * link_half_l
            across = math.sin(a) * link_w
            ring_pts.append(center + axis * along + side_v * across)
        append_tube_curve(bm, ring_pts, [wire_r] * 6, sides=4, closed_loop=True)
