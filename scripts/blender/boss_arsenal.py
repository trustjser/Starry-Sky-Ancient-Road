import math
import bmesh
from mathutils import Euler, Matrix, Vector
import boss_kit as kit


def _finish_bmesh(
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
    """Recalculate normals, bevel only true sharp creases, and emit a clean Blender mesh."""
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
    return kit.mesh_from_bmesh(
        name,
        bm,
        mat,
        parent=parent,
        location=location,
        rotation=rotation,
        bevel_width=0.0,
    )


def _append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=None):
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
        except ValueError:
            pass
        try:
            bm.faces.new(rings[-1])
        except ValueError:
            pass
    return rings


def _append_box(bm, size, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0), taper=(1.0, 1.0)):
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
    _append_loft(bm, [bot, top], cap_ends=True, closed_ring=True, xform=xform)


def _append_tube_curve(bm, points, radii, sides=8, cap_ends=True, xform=None, closed_loop=False):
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

    if closed_loop:
        sections.append(sections[0])
        _append_loft(bm, sections, cap_ends=False, closed_ring=True, xform=xform)
    else:
        _append_loft(bm, sections, cap_ends=cap_ends, closed_ring=True, xform=xform)


def _append_blade_arc(bm, inner_pts, outer_pts, thicknesses, xform=None, mid_bias=0.36):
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
    _append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=xform)


def _append_arc_segment(bm, radius, thickness, depth, a_start, a_end, steps, y_pos=0.0):
    """Append a curved bronze armillary ring segment in the vertical X-Z plane."""
    sections = []
    hw, hd = thickness * 0.5, depth * 0.5
    for i in range(steps + 1):
        u = i / steps
        a = a_start + (a_end - a_start) * u
        ca, sa = math.cos(a), math.sin(a)
        r_in, r_out = radius - hw, radius + hw
        sections.append([
            (r_in * ca, y_pos - hd, r_in * sa),
            (r_out * ca, y_pos - hd, r_out * sa),
            (r_out * ca, y_pos + hd, r_out * sa),
            (r_in * ca, y_pos + hd, r_in * sa),
        ])
    _append_loft(bm, sections, cap_ends=True, closed_ring=True)


def _append_ruin_shard(bm, radius, height, sides, seed, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)):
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
    _append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=xform)


def build_halos(root, mats):
    """Build the outer broken celestial armillary ring and inner 8-blade Bagua flying-sword wheel."""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    rune_glow = mats["BossRuneGlow"]
    core_glow = mats["BossCoreGlow"]

    # Outer broken celestial armillary ring (behind torso at Y = +0.78)
    halo_outer = kit.make_pivot("HaloOuter", location=(0.0, 0.78, 1.15), parent=root)
    bm_out_bronze = bmesh.new()
    bm_out_gilt = bmesh.new()
    bm_out_stone = bmesh.new()
    bm_out_rune = bmesh.new()

    outer_arcs = [
        (-0.32, 0.88, 14),
        (1.08, 2.06, 12),
        (2.26, 3.46, 14),
        (3.72, 4.65, 11),
        (4.92, 5.74, 10),
    ]
    for a0, a1, steps in outer_arcs:
        _append_arc_segment(bm_out_bronze, 2.86, 0.24, 0.16, a0, a1, steps)
        _append_arc_segment(bm_out_gilt, 3.02, 0.06, 0.20, a0 + 0.03, a1 - 0.03, max(6, steps - 2))
        mid = 0.5 * (a0 + a1)
        _append_box(
            bm_out_rune,
            (0.14, 0.21, 0.34),
            location=(2.86 * math.cos(mid), 0.0, 2.86 * math.sin(mid)),
            rotation=(0.0, -mid + math.pi * 0.5, 0.0),
        )

    # Floating broken sundial teeth orbiting outer ring
    for i in range(12):
        a = (2.0 * math.pi * i) / 12.0 + 0.13
        target_bm = bm_out_gilt if i % 3 == 0 else bm_out_stone
        h = 0.44 if i % 2 == 0 else 0.30
        _append_box(
            target_bm,
            (0.11, 0.12, h),
            location=(3.24 * math.cos(a), 0.0, 3.24 * math.sin(a)),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            taper=(0.22, 0.45),
        )

    _finish_bmesh("OuterRingBronze", bm_out_bronze, bronze, parent=halo_outer, bevel_width=0.012, angle_deg=76.0)
    _finish_bmesh("OuterRingGilt", bm_out_gilt, gilt, parent=halo_outer, bevel_width=0.008, angle_deg=76.0)
    _finish_bmesh("OuterSpokesStone", bm_out_stone, stone, parent=halo_outer, bevel_width=0.008, angle_deg=76.0)
    _finish_bmesh("OuterRuneTablets", bm_out_rune, rune_glow, parent=halo_outer, bevel_width=0.006, angle_deg=76.0)

    # Inner counter-rotating 8-blade Bagua flying-sword wheel (Y = +0.52)
    halo_inner = kit.make_pivot("HaloInner", location=(0.0, 0.52, 1.15), parent=root)
    bm_in_bronze = bmesh.new()
    bm_in_gilt = bmesh.new()
    bm_in_core = bmesh.new()
    bm_in_rune = bmesh.new()

    for idx in range(4):
        a0 = idx * (math.pi * 0.5) + 0.09
        a1 = a0 + math.pi * 0.38
        _append_arc_segment(bm_in_gilt, 1.96, 0.13, 0.11, a0, a1, 10)

    # 8 sculpted double-edged flying-sword blades + Bagua energy nodes
    for i in range(8):
        a = (2.0 * math.pi * i) / 8.0
        ca, sa = math.cos(a), math.sin(a)
        xform = Matrix.Translation(Vector((2.00 * ca, 0.0, 2.00 * sa))) @ Euler(
            (0.0, -a + math.pi * 0.5, 0.0), "XYZ"
        ).to_matrix().to_4x4()
        target_bm = bm_in_bronze if i % 2 else bm_in_gilt
        # Diamond cross-section sword spoke extending radially outward (+Z in local xform)
        sword_sections = [
            [(-0.07, 0.0, -0.02), (0.0, -0.045, -0.02), (0.07, 0.0, -0.02), (0.0, 0.045, -0.02)],
            [(-0.085, 0.0, 0.18), (0.0, -0.052, 0.18), (0.085, 0.0, 0.18), (0.0, 0.052, 0.18)],
            [(-0.055, 0.0, 0.44), (0.0, -0.034, 0.44), (0.055, 0.0, 0.44), (0.0, 0.034, 0.44)],
            [(-0.008, 0.0, 0.68), (0.0, -0.008, 0.68), (0.008, 0.0, 0.68), (0.0, 0.008, 0.68)],
        ]
        _append_loft(target_bm, sword_sections, cap_ends=True, closed_ring=True, xform=xform)
        # Tiny crossguard collar at sword root
        _append_box(
            bm_in_gilt,
            (0.20, 0.11, 0.06),
            location=(1.99 * ca, 0.0, 1.99 * sa),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
        )
        # Glowing node gem
        gem_bm = bm_in_core if i % 2 == 0 else bm_in_rune
        _append_box(
            gem_bm,
            (0.09, 0.13, 0.14),
            location=(1.94 * ca, 0.0, 1.94 * sa),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            taper=(0.7, 0.7),
        )

    _finish_bmesh("InnerSwordsBronze", bm_in_bronze, bronze, parent=halo_inner, bevel_width=0.006, angle_deg=76.0)
    _finish_bmesh("InnerWheelAndSwordsGilt", bm_in_gilt, gilt, parent=halo_inner, bevel_width=0.006, angle_deg=76.0)
    _finish_bmesh("InnerNodeGemsCore", bm_in_core, core_glow, parent=halo_inner, bevel_width=0.004, angle_deg=76.0)
    _finish_bmesh("InnerNodeGemsRune", bm_in_rune, rune_glow, parent=halo_inner, bevel_width=0.004, angle_deg=76.0)

    return halo_outer, halo_inner


def _build_arm_limb(
    pivot,
    tag,
    side,
    scale,
    is_lower,
    p_el,
    p_wr,
    p_palm,
    weapon_rot,
    bronze,
    gilt,
    rune_glow,
):
    """Build one sculpted multi-section armored arm + elbow blade-fin + articulated clawed gauntlet."""
    s = scale
    bm_bronze = bmesh.new()
    bm_gilt = bmesh.new()
    bm_rune = bmesh.new()

    p_sh = Vector((0.0, 0.0, 0.0))
    v_upper = (p_el - p_sh).normalized()
    v_fore = (p_wr - p_el).normalized()
    v_hand = (p_palm - p_wr).normalized()

    # Local outward & dorsal helpers for upper and forearm segments
    out_hint = Vector((side, -0.15, 0.0)).normalized()
    u_out = (out_hint - v_upper * out_hint.dot(v_upper)).normalized()
    u_back = v_upper.cross(u_out).normalized()
    if u_back.y < 0.0:
        u_back = -u_back

    f_out = (out_hint - v_fore * out_hint.dot(v_fore)).normalized()
    f_up = f_out.cross(v_fore).normalized()
    if f_up.z < 0.0:
        f_up = -f_up

    # 1. Rounded sculpted deltoid shoulder cap nestled snugly into torso pauldron socket
    sh_pts = [
        p_sh - v_upper * (0.14 * s),
        p_sh - v_upper * (0.04 * s),
        p_sh + v_upper * (0.08 * s),
        p_sh + v_upper * (0.20 * s),
    ]
    sh_rads = [
        (0.16 * s, 0.16 * s),
        (0.27 * s, 0.25 * s),
        (0.28 * s, 0.26 * s),
        (0.23 * s, 0.22 * s),
    ]
    _append_tube_curve(bm_bronze, sh_pts, sh_rads, sides=8)
    # Gilt deltoid lower rim band
    _append_tube_curve(
        bm_gilt,
        [p_sh + v_upper * (0.15 * s), p_sh + v_upper * (0.22 * s)],
        [(0.26 * s, 0.24 * s), (0.235 * s, 0.22 * s)],
        sides=8,
    )

    # 2. Tapered muscular bicep / humerus armor sleeve (continuous from shoulder to elbow)
    hum_pts = [
        p_sh + v_upper * (0.14 * s),
        p_sh.lerp(p_el, 0.36),
        p_sh.lerp(p_el, 0.68),
        p_el - v_upper * (0.04 * s),
        p_el + v_upper * (0.05 * s),
    ]
    hum_rads = [
        (0.225 * s, 0.215 * s),
        (0.240 * s, 0.220 * s),
        (0.200 * s, 0.190 * s),
        (0.175 * s, 0.170 * s),
        (0.145 * s, 0.145 * s),
    ]
    _append_tube_curve(bm_bronze, hum_pts, hum_rads, sides=8)

    # Beveled outer gilt bicep ridge plate
    bicep_ridge_pts = [
        p_sh.lerp(p_el, 0.24) + u_out * (0.215 * s),
        p_sh.lerp(p_el, 0.52) + u_out * (0.235 * s),
        p_sh.lerp(p_el, 0.80) + u_out * (0.185 * s),
    ]
    _append_tube_curve(bm_gilt, bicep_ridge_pts, [(0.046 * s, 0.036 * s), (0.058 * s, 0.042 * s), (0.036 * s, 0.028 * s)], sides=6)

    # 3. Sculpted elbow joint dome + dramatic swept-back curved elbow blade-fin (护肘飞刃)
    el_joint_pts = [
        p_el - (v_upper + v_fore).normalized() * (0.14 * s),
        p_el,
        p_el + (v_upper + v_fore).normalized() * (0.14 * s),
    ]
    _append_tube_curve(bm_bronze, el_joint_pts, [0.16 * s, 0.215 * s, 0.16 * s], sides=8)

    # Gilt elbow guard collar wrapping the joint crease
    el_guard_pts = [
        p_el - v_upper * (0.08 * s) + u_out * (0.07 * s),
        p_el + u_out * (0.145 * s) + u_back * (0.07 * s),
        p_el + v_fore * (0.10 * s) + f_out * (0.07 * s),
    ]
    _append_tube_curve(bm_gilt, el_guard_pts, [0.072 * s, 0.095 * s, 0.068 * s], sides=6)

    # Swept-back curved elbow blade-fin flaring dramatically outward & backward (+Y / +Z)
    fin_dir = (u_back * 0.72 + u_out * 0.56 - v_upper * 0.42).normalized()
    fin_in = [
        p_el - v_upper * (0.10 * s) + u_out * (0.11 * s),
        p_el + u_out * (0.15 * s) + u_back * (0.07 * s),
        p_el + v_fore * (0.12 * s) + f_out * (0.11 * s),
    ]
    fin_out = [
        p_el - v_upper * (0.16 * s) + fin_dir * (0.36 * s),
        p_el + fin_dir * (0.52 * s) + u_out * (0.13 * s),
        p_el + v_fore * (0.06 * s) + fin_dir * (0.28 * s),
    ]
    _append_blade_arc(bm_gilt, fin_in, fin_out, [0.036 * s, 0.048 * s, 0.024 * s])

    # 4. Tapered sculptural forearm vambrace + scalloped flared gilt wrist cuff
    fore_pts = [
        p_el - v_fore * (0.04 * s),
        p_el.lerp(p_wr, 0.22),
        p_el.lerp(p_wr, 0.58),
        p_el.lerp(p_wr, 0.84),
        p_wr,
        p_wr + v_fore * (0.07 * s),
    ]
    fore_rads = [
        (0.165 * s, 0.165 * s),
        (0.210 * s, 0.198 * s),
        (0.190 * s, 0.180 * s),
        (0.155 * s, 0.150 * s),
        (0.218 * s, 0.205 * s),  # Scalloped flared wrist cuff!
        (0.185 * s, 0.175 * s),
    ]
    _append_tube_curve(bm_bronze, fore_pts, fore_rads, sides=8)

    # Flared scalloped gilt cuff rim around wrist
    _append_tube_curve(
        bm_gilt,
        [p_el.lerp(p_wr, 0.88), p_wr, p_wr + v_fore * (0.06 * s)],
        [(0.175 * s, 0.168 * s), (0.236 * s, 0.222 * s), (0.205 * s, 0.195 * s)],
        sides=8,
    )

    # Outer beveled gilt vambrace spine + recessed cyan rune vein
    vamb_gilt_pts = [
        p_el.lerp(p_wr, 0.16) + f_out * (0.198 * s) + f_up * (0.045 * s),
        p_el.lerp(p_wr, 0.54) + f_out * (0.210 * s) + f_up * (0.045 * s),
        p_el.lerp(p_wr, 0.90) + f_out * (0.192 * s) + f_up * (0.035 * s),
    ]
    _append_tube_curve(bm_gilt, vamb_gilt_pts, [0.036 * s, 0.048 * s, 0.040 * s], sides=6)

    vamb_rune_pts = [
        p_el.lerp(p_wr, 0.22) + f_out * (0.208 * s) - f_up * (0.032 * s),
        p_el.lerp(p_wr, 0.78) + f_out * (0.196 * s) - f_up * (0.032 * s),
    ]
    _append_tube_curve(bm_rune, vamb_rune_pts, [0.024 * s, 0.022 * s], sides=6)

    # 5. Articulated Clawed Bronze Gauntlet (beveled palm/knuckle plate + 4 curving fingers + thumb)
    if not is_lower and weapon_rot is not None:
        # Upper Arm Gauntlet: firmly clenched clawed fist aligned to the exact weapon shaft axis!
        w_mat = Euler(weapon_rot, "XYZ").to_matrix()
        w_shaft = (w_mat @ Vector((0.0, 0.0, 1.0))).normalized()
        # Outward normal from shaft toward back of hand (roughly along side * X and slightly back toward wrist)
        back_dir = (p_wr - p_palm)
        back_dir = (back_dir - w_shaft * back_dir.dot(w_shaft)).normalized()
        front_dir = -back_dir
        palm_side = w_shaft.cross(back_dir).normalized()
        # Ensure fingers curl from outer dorsal knuckle around front (-Y) toward inner palm
        if palm_side.x * side < 0.0:
            palm_side = -palm_side

        # Armored metacarpal / palm backplate bridging wrist cuff smoothly into knuckle ridge
        palm_center = p_palm + back_dir * (0.105 * s)
        hand_pts = [
            p_wr,
            p_wr.lerp(palm_center, 0.55),
            palm_center,
            palm_center + palm_side * (0.04 * s) + front_dir * (0.03 * s),
        ]
        hand_rads = [
            (0.135 * s, 0.115 * s),
            (0.145 * s, 0.115 * s),
            (0.140 * s, 0.095 * s),
            (0.110 * s, 0.075 * s),
        ]
        _append_tube_curve(bm_bronze, hand_pts, hand_rads, sides=6)

        # Raised gilt knuckle-guard bar spanning across the 4 finger roots
        knuckle_base = p_palm + back_dir * (0.07 * s) + palm_side * (0.095 * s)
        knuckle_pts = [
            knuckle_base - w_shaft * (0.135 * s),
            knuckle_base,
            knuckle_base + w_shaft * (0.135 * s),
        ]
        _append_tube_curve(bm_gilt, knuckle_pts, [0.036 * s, 0.048 * s, 0.036 * s], sides=6)

        # 4 Articulated Curving Armored Fingers wrapped tightly around weapon shaft at P_palm
        grip_r = 0.088 * s
        for f_idx, z_frac in enumerate([-0.108, -0.036, 0.036, 0.108]):
            f_scale = 1.0 if f_idx in (1, 2) else 0.90
            c_shaft = p_palm + w_shaft * (z_frac * s)
            # Curl from outer-back knuckle -> outer side -> front of shaft -> inner-front claw tip
            f_pts = [
                c_shaft + back_dir * (grip_r * 0.95) + palm_side * (grip_r * 0.92),
                c_shaft + palm_side * (grip_r * 1.18) + front_dir * (grip_r * 0.28),
                c_shaft + palm_side * (grip_r * 0.55) + front_dir * (grip_r * 1.15),
                c_shaft - palm_side * (grip_r * 0.42) + front_dir * (grip_r * 1.02),
                c_shaft - palm_side * (grip_r * 0.88) + front_dir * (grip_r * 0.36),
            ]
            # Proximal armored bronze phalanges
            _append_tube_curve(
                bm_bronze,
                f_pts[:3],
                [0.034 * s * f_scale, 0.030 * s * f_scale, 0.026 * s * f_scale],
                sides=5,
            )
            # Distal curved gilded claw tip
            _append_tube_curve(
                bm_gilt,
                f_pts[2:],
                [0.026 * s * f_scale, 0.020 * s * f_scale, 0.008 * s * f_scale],
                sides=5,
            )

        # Opposable Armored Thumb curling over upper inner side of the weapon shaft
        th_c = p_palm + w_shaft * (0.125 * s)
        thumb_pts = [
            p_palm + back_dir * (0.11 * s) - palm_side * (0.05 * s) + w_shaft * (0.04 * s),
            th_c + back_dir * (0.04 * s) - palm_side * (grip_r * 1.15),
            th_c + front_dir * (grip_r * 0.65) - palm_side * (grip_r * 0.92),
            th_c + front_dir * (grip_r * 1.12) - palm_side * (grip_r * 0.15) - w_shaft * (0.02 * s),
        ]
        _append_tube_curve(bm_bronze, thumb_pts[:3], [0.038 * s, 0.033 * s, 0.027 * s], sides=5)
        _append_tube_curve(bm_gilt, thumb_pts[2:], [0.027 * s, 0.011 * s], sides=5)
    else:
        # Lower Arm Gauntlet: expressive open ritual-seal claws framing StarSeal!
        fwd_h = v_hand
        # Palm faces inward toward StarSeal (-side * X)
        in_dir = Vector((-side, -0.20, 0.05)).normalized()
        in_dir = (in_dir - fwd_h * in_dir.dot(fwd_h)).normalized()
        up_h = in_dir.cross(fwd_h).normalized()
        if up_h.z < 0.0:
            up_h = -up_h

        # Beveled armored palm & back-of-hand plate
        palm_pts = [
            p_wr,
            p_wr.lerp(p_palm, 0.55),
            p_palm,
        ]
        _append_tube_curve(
            bm_bronze,
            palm_pts,
            [(0.135 * s, 0.095 * s), (0.155 * s, 0.092 * s), (0.145 * s, 0.078 * s)],
            sides=6,
        )
        # Gilt dorsal hand-back crest & knuckle bar
        _append_tube_curve(
            bm_gilt,
            [
                p_palm - in_dir * (0.075 * s) - up_h * (0.13 * s),
                p_palm - in_dir * (0.095 * s),
                p_palm - in_dir * (0.075 * s) + up_h * (0.13 * s),
            ],
            [0.032 * s, 0.045 * s, 0.032 * s],
            sides=6,
        )

        # 4 Expressive Splayed Ritual-Seal Fingers gracefully curving inward toward StarSeal
        finger_specs = [
            # (up_offset, length_scale, inward_curl, spread_z)
            (0.105, 1.05, 0.85, 0.24),
            (0.035, 1.16, 1.05, 0.07),
            (-0.035, 1.12, 1.10, -0.08),
            (-0.105, 0.94, 0.90, -0.24),
        ]
        for u_off, l_sc, curl, spread in finger_specs:
            base = p_palm + up_h * (u_off * s)
            f_dir = (fwd_h + up_h * spread).normalized()
            f_pts = [
                base,
                base + f_dir * (0.11 * s * l_sc) + in_dir * (0.03 * s * curl),
                base + f_dir * (0.21 * s * l_sc) + in_dir * (0.11 * s * curl),
                base + f_dir * (0.27 * s * l_sc) + in_dir * (0.22 * s * curl),
            ]
            _append_tube_curve(bm_bronze, f_pts[:3], [0.040 * s, 0.034 * s, 0.026 * s], sides=5)
            _append_tube_curve(bm_gilt, f_pts[2:], [0.026 * s, 0.011 * s], sides=5)

        # Opposable Ritual Thumb arching upward & inward toward the crown of StarSeal
        t_base = p_wr.lerp(p_palm, 0.65) + up_h * (0.10 * s) + in_dir * (0.04 * s)
        t_pts = [
            t_base,
            t_base + (fwd_h * 0.55 + up_h * 0.72 + in_dir * 0.42).normalized() * (0.12 * s),
            t_base + (fwd_h * 0.58 + up_h * 0.60 + in_dir * 0.68).normalized() * (0.23 * s),
            t_base + (fwd_h * 0.52 + up_h * 0.36 + in_dir * 0.90).normalized() * (0.30 * s),
        ]
        _append_tube_curve(bm_bronze, t_pts[:3], [0.042 * s, 0.035 * s, 0.027 * s], sides=5)
        _append_tube_curve(bm_gilt, t_pts[2:], [0.027 * s, 0.011 * s], sides=5)

    _finish_bmesh(f"{tag}_ArmorBronze", bm_bronze, bronze, parent=pivot, bevel_width=0.008 * s, angle_deg=76.0)
    _finish_bmesh(f"{tag}_ArmorGilt", bm_gilt, gilt, parent=pivot, bevel_width=0.006 * s, angle_deg=76.0)
    _finish_bmesh(f"{tag}_RuneInlay", bm_rune, rune_glow, parent=pivot, bevel_width=0.0)


def _build_halberd(arm_ur, p_palm_r, weapon_rot_r, bronze, gilt, core_glow, rune_glow):
    """Build sculpted 太古方天断戟 with true curved crescent moon blade, gilt guard wings & fluted spear tip."""
    halberd = kit.make_pivot("WeaponHalberd", location=p_palm_r, rotation=weapon_rot_r, parent=arm_ur)

    bm_bronze = bmesh.new()
    bm_gilt = bmesh.new()
    bm_core = bmesh.new()
    bm_rune = bmesh.new()

    # 1. Octagonal bronze polearm shaft + spaced gilt binding/grip rings
    shaft_pts = [(0.0, 0.0, z) for z in (-1.68, -0.80, 0.0, 1.05, 1.95, 2.34)]
    shaft_rads = [0.052, 0.056, 0.060, 0.058, 0.064, 0.060]
    _append_tube_curve(bm_bronze, shaft_pts, shaft_rads, sides=8)

    # Spaced gilt grip collars & shaft ferrules
    for z_ring, r_ring, h_ring in [
        (-1.62, 0.082, 0.14),
        (-0.24, 0.078, 0.08),
        (0.24, 0.078, 0.08),
        (1.08, 0.078, 0.10),
        (1.66, 0.086, 0.10),
        (2.24, 0.092, 0.12),
    ]:
        _append_tube_curve(
            bm_gilt,
            [(0.0, 0.0, z_ring - h_ring * 0.5), (0.0, 0.0, z_ring), (0.0, 0.0, z_ring + h_ring * 0.5)],
            [r_ring * 0.86, r_ring, r_ring * 0.86],
            sides=8,
        )

    # 2. Fluted bottom bronze pommel spike (戟镦)
    pommel_sections = [
        [(-0.075, 0.0, -1.68), (0.0, -0.075, -1.68), (0.075, 0.0, -1.68), (0.0, 0.075, -1.68)],
        [(-0.090, 0.0, -1.80), (0.0, -0.090, -1.80), (0.090, 0.0, -1.80), (0.0, 0.090, -1.80)],
        [(-0.008, 0.0, -2.22), (0.0, -0.008, -2.22), (0.008, 0.0, -2.22), (0.0, 0.008, -2.22)],
    ]
    _append_loft(bm_bronze, pommel_sections, cap_ends=True, closed_ring=True)

    # 3. Sculpted gilt guard wings & mounting collar (吞口护耳 + 月牙连接桥)
    _append_box(bm_bronze, (0.20, 0.18, 0.56), location=(0.0, 0.0, 1.98), taper=(0.88, 0.88))

    # Sweeping dragon-wing guard flanges flanking the spear socket
    for wing_side in (-1.0, 1.0):
        w_in = [
            (wing_side * 0.07, 0.0, 2.14),
            (wing_side * 0.08, 0.0, 2.26),
            (wing_side * 0.06, 0.0, 2.38),
        ]
        w_out = [
            (wing_side * 0.24, 0.0, 2.10),
            (wing_side * 0.34, 0.0, 2.32),
            (wing_side * 0.20, 0.0, 2.48),
        ]
        _append_blade_arc(bm_gilt, w_in, w_out, [0.032, 0.040, 0.022])

    # Twin arched gilt mounting bridges linking shaft collar to the inner concave crescent spine (open moon window!)
    _append_tube_curve(
        bm_gilt,
        [(0.06, 0.0, 2.16), (0.24, 0.0, 2.24), (0.42, 0.0, 2.20)],
        [(0.044, 0.036), (0.038, 0.032), (0.042, 0.034)],
        sides=6,
    )
    _append_tube_curve(
        bm_gilt,
        [(0.06, 0.0, 1.76), (0.24, 0.0, 1.68), (0.42, 0.0, 1.72)],
        [(0.044, 0.036), (0.038, 0.032), (0.042, 0.034)],
        sides=6,
    )

    # 4. Fluted diamond-section spear blade tip (戟锋)
    spear_specs = [
        # (z, half_w_x, half_t_y)
        (2.30, 0.145, 0.055),
        (2.46, 0.105, 0.050),  # Sleek concave fuller waist
        (2.74, 0.138, 0.052),  # Broadened diamond belly
        (3.08, 0.078, 0.034),
        (3.40, 0.008, 0.008),  # Needle-sharp tip
    ]
    spear_sections = [
        [(-wx, 0.0, z), (0.0, -ty, z), (wx, 0.0, z), (0.0, ty, z)] for z, wx, ty in spear_specs
    ]
    _append_loft(bm_gilt, spear_sections, cap_ends=True, closed_ring=True)
    # Dark bronze recessed central spear flute spine + glowing heart core diamond
    _append_tube_curve(bm_bronze, [(0.0, 0.0, 2.34), (0.0, 0.0, 3.12)], [(0.036, 0.056), (0.012, 0.022)], sides=6)
    _append_box(bm_core, (0.06, 0.08, 0.24), location=(0.0, 0.0, 2.58), taper=(0.35, 0.6))

    # 5. True Curved Crescent Moon Halberd Blade (方天月牙戟刃) + exact curved Molten-Gold Cutting Edge
    n_arc = 16
    z_center = 1.98
    half_h = 0.80
    crescent_in = []
    crescent_out = []
    crescent_t = []
    molten_in = []
    molten_out = []
    molten_t = []
    spine_gilt_pts = []
    spine_gilt_rads = []

    for i in range(n_arc + 1):
        t = -1.0 + 2.0 * (i / n_arc)  # -1 (lower hooked horn) -> +1 (upper hooked horn)
        # Graceful vertical crescent sweep (upper horn lifts slightly higher)
        z = z_center + half_h * t + 0.03 * t
        # Inward-hooking concave inner spine curve
        x_in = 0.45 - 0.24 * (t * t) + 0.02 * t
        # Sweeping convex outer crescent moon curve
        belly = max(0.0, math.cos(0.5 * math.pi * t)) ** 0.76
        chord_w = 0.60 * belly
        x_out = x_in + chord_w + 0.014

        crescent_in.append((x_in, 0.0, z))
        crescent_out.append((x_out, 0.0, z))
        crescent_t.append(0.012 + 0.044 * belly)

        # Curved razor molten-gold cutting edge hugging outer convex arc seamlessly
        mx_in = x_in + chord_w * 0.85
        mx_out = x_out + 0.036 * (0.28 + 0.72 * belly)
        molten_in.append((mx_in, 0.0, z))
        molten_out.append((mx_out, 0.0, z))
        molten_t.append(0.009 + 0.024 * belly)

        if abs(t) <= 0.86:
            spine_gilt_pts.append((x_in - 0.012, 0.0, z))
            spine_gilt_rads.append((0.022 + 0.012 * belly, 0.030 + 0.014 * belly))

    _append_blade_arc(bm_bronze, crescent_in, crescent_out, crescent_t, mid_bias=0.34)
    _append_blade_arc(bm_core, molten_in, molten_out, molten_t, mid_bias=0.45)
    _append_tube_curve(bm_gilt, spine_gilt_pts, spine_gilt_rads, sides=6)

    # Subtle glowing cyan rune sigil inset near the heart of the crescent blade
    _append_box(bm_rune, (0.09, 0.085, 0.28), location=(0.64, 0.0, 1.98), taper=(0.55, 0.7))

    _finish_bmesh("HalberdBodyBronze", bm_bronze, bronze, parent=halberd, bevel_width=0.008, angle_deg=76.0)
    _finish_bmesh("HalberdFittingsGilt", bm_gilt, gilt, parent=halberd, bevel_width=0.006, angle_deg=76.0)
    _finish_bmesh("HalberdMoltenEdge", bm_core, core_glow, parent=halberd, bevel_width=0.0)
    _finish_bmesh("HalberdRuneInlay", bm_rune, rune_glow, parent=halberd, bevel_width=0.0)
    return halberd


def _build_ge(arm_ul, p_palm_l, weapon_rot_l, bronze, gilt, core_glow, rune_glow):
    """Build sculpted 曲胡青铜断戈 with curved downward 援 blade, swept vertical 胡 throat, rear 内 butt & gilt collar."""
    ge = kit.make_pivot("WeaponGe", location=p_palm_l, rotation=weapon_rot_l, parent=arm_ul)

    bm_bronze = bmesh.new()
    bm_gilt = bmesh.new()
    bm_core = bmesh.new()
    bm_rune = bmesh.new()

    # 1. Octagonal bronze polearm shaft + spaced gilt binding/grip rings
    shaft_pts = [(0.0, 0.0, z) for z in (-1.58, -0.75, 0.0, 1.00, 1.88, 2.34)]
    shaft_rads = [0.052, 0.056, 0.060, 0.058, 0.064, 0.056]
    _append_tube_curve(bm_bronze, shaft_pts, shaft_rads, sides=8)

    for z_ring, r_ring, h_ring in [
        (-1.52, 0.080, 0.14),
        (-0.24, 0.078, 0.08),
        (0.24, 0.078, 0.08),
        (1.04, 0.076, 0.10),
        (1.62, 0.084, 0.10),
        (2.26, 0.084, 0.12),
    ]:
        _append_tube_curve(
            bm_gilt,
            [(0.0, 0.0, z_ring - h_ring * 0.5), (0.0, 0.0, z_ring), (0.0, 0.0, z_ring + h_ring * 0.5)],
            [r_ring * 0.86, r_ring, r_ring * 0.86],
            sides=8,
        )

    # Bottom fluted bronze pommel spike (戈镦) & compact top crowned finial (戈顶锋)
    pom_sections = [
        [(-0.072, 0.0, -1.58), (0.0, -0.072, -1.58), (0.072, 0.0, -1.58), (0.0, 0.072, -1.58)],
        [(-0.084, 0.0, -1.70), (0.0, -0.084, -1.70), (0.084, 0.0, -1.70), (0.0, 0.084, -1.70)],
        [(-0.008, 0.0, -2.08), (0.0, -0.008, -2.08), (0.008, 0.0, -2.08), (0.0, 0.008, -2.08)],
    ]
    _append_loft(bm_bronze, pom_sections, cap_ends=True, closed_ring=True)

    finial_sections = [
        [(-0.095, 0.0, 2.30), (0.0, -0.062, 2.30), (0.095, 0.0, 2.30), (0.0, 0.062, 2.30)],
        [(-0.078, 0.0, 2.52), (0.0, -0.048, 2.52), (0.078, 0.0, 2.52), (0.0, 0.048, 2.52)],
        [(-0.008, 0.0, 2.86), (0.0, -0.008, 2.86), (0.008, 0.0, 2.86), (0.0, 0.008, 2.86)],
    ]
    _append_loft(bm_gilt, finial_sections, cap_ends=True, closed_ring=True)

    # 2. Ornate Gilt Binding Collar (秘箍/穿缚) wrapping the 戈 junction
    _append_box(bm_gilt, (0.20, 0.19, 0.44), location=(0.0, 0.0, 2.02), taper=(0.90, 0.90))
    for diag in (-1.0, 1.0):
        _append_box(
            bm_bronze,
            (0.24, 0.21, 0.055),
            location=(0.0, 0.0, 2.02),
            rotation=(0.0, diag * 0.45, 0.0),
        )

    # 3. Authentic Tapering Downward-Curved Main Blade (援) extending outward (-X)
    n_yuan = 10
    yuan_top = []
    yuan_bot = []
    yuan_t = []
    edge_in = []
    edge_out = []
    edge_t = []
    ridge_pts = []
    ridge_rads = []

    for i in range(n_yuan + 1):
        u = i / n_yuan
        x = -0.06 - 1.22 * u
        # Gentle arching upper back curving downward toward ferocious beak tip
        z_top = 2.18 + 0.04 * math.sin(math.pi * u) - 0.42 * (u ** 1.85)
        # Tapered width from thick throat down to razor beak tip
        width = 0.34 * ((1.0 - u) ** 0.72) + 0.016
        z_bot = z_top - width

        yuan_top.append((x, 0.0, z_top))
        yuan_bot.append((x, 0.0, z_bot))
        yuan_t.append(0.010 + 0.044 * (1.0 - 0.72 * u))

        # Curved molten cutting edge hugging the underside & tip of 援
        edge_in.append((x, 0.0, z_bot + width * 0.28))
        edge_out.append((x - 0.025 * u, 0.0, z_bot - 0.038 * (1.0 - 0.55 * u)))
        edge_t.append(0.009 + 0.024 * (1.0 - 0.60 * u))

        if u <= 0.88:
            ridge_pts.append((x, 0.0, z_top - width * 0.44))
            ridge_rads.append((0.024 * (1.0 - 0.55 * u), 0.052 * (1.0 - 0.55 * u)))

    _append_blade_arc(bm_bronze, yuan_top, yuan_bot, yuan_t, mid_bias=0.44)
    _append_blade_arc(bm_core, edge_in, edge_out, edge_t, mid_bias=0.45)
    # Raised central gilt bronze spine ridge (援脊)
    _append_tube_curve(bm_gilt, ridge_pts, ridge_rads, sides=6)

    # 4. Swept Vertical Throat Edge (胡) descending gracefully along the front of the shaft + glowing fracture vein
    n_hu = 6
    hu_in = []
    hu_out = []
    hu_t = []
    for i in range(n_hu + 1):
        u = i / n_hu
        z = 1.92 - 0.76 * u
        x_in = -0.055
        # Curves boldly out under 援 then sweeps cleanly down into a sharp throat point
        reach = 0.34 * ((1.0 - u) ** 0.85) + 0.05 * math.sin(math.pi * u) + 0.015
        hu_in.append((x_in, 0.0, z))
        hu_out.append((x_in - reach, 0.0, z - 0.02 * u))
        hu_t.append(0.010 + 0.036 * (1.0 - 0.65 * u))

    _append_blade_arc(bm_bronze, hu_in, hu_out, hu_t, mid_bias=0.35)

    # 3 ancient gilt lashing studs (穿) along throat-to-shaft junction
    for k in range(3):
        _append_box(bm_gilt, (0.06, 0.11, 0.085), location=(-0.11, 0.0, 1.74 - k * 0.18), taper=(0.8, 0.8))

    # Glowing fracture vein cleaving through the swept throat blade (胡裂纹)
    vein_pts = [
        (-0.08, 0.0, 1.76),
        (-0.22, 0.0, 1.62),
        (-0.18, 0.0, 1.44),
        (-0.26, 0.0, 1.28),
    ]
    _append_tube_curve(bm_core, vein_pts, [(0.020, 0.044), (0.024, 0.048), (0.020, 0.042), (0.012, 0.030)], sides=6)
    # Subtle cyan arcane rune pulse at throat heart
    _append_box(bm_rune, (0.065, 0.09, 0.18), location=(-0.21, 0.0, 1.56), rotation=(0.0, 0.25, 0.0))

    # 5. Ornamental Notched Rear Butt (内) projecting behind the shaft (+X)
    nei_top = [(0.05, 0.0, 2.18), (0.28, 0.0, 2.21), (0.48, 0.0, 2.15), (0.54, 0.0, 2.08)]
    nei_bot = [(0.05, 0.0, 1.94), (0.28, 0.0, 1.92), (0.46, 0.0, 1.97), (0.52, 0.0, 2.02)]
    _append_blade_arc(bm_bronze, nei_top, nei_bot, [0.042, 0.040, 0.034, 0.022], mid_bias=0.50)
    # Gilt ceremonial border framing rear butt 内
    _append_tube_curve(
        bm_gilt,
        [(0.06, 0.0, 2.18), (0.32, 0.0, 2.21), (0.52, 0.0, 2.10), (0.46, 0.0, 1.96), (0.06, 0.0, 1.94)],
        [(0.022, 0.046)] * 5,
        sides=6,
    )

    _finish_bmesh("GeBodyBronze", bm_bronze, bronze, parent=ge, bevel_width=0.008, angle_deg=76.0)
    _finish_bmesh("GeFittingsGilt", bm_gilt, gilt, parent=ge, bevel_width=0.006, angle_deg=76.0)
    _finish_bmesh("GeMoltenEdge", bm_core, core_glow, parent=ge, bevel_width=0.0)
    _finish_bmesh("GeRuneFissure", bm_rune, rune_glow, parent=ge, bevel_width=0.0)
    return ge


def _build_star_seal(torso, mats):
    """Build tiered Imperial Star Seal (镇星大印) with stepped gilt molding, arched dragon knob & glowing cyan rune grid."""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    rune_glow = mats["BossRuneGlow"]

    seal = kit.make_pivot("StarSeal", location=(0.0, -1.52, -0.54), rotation=(0.30, 0.0, 0.785), parent=torso)

    bm_bronze = bmesh.new()
    bm_gilt = bmesh.new()
    bm_rune = bmesh.new()
    bm_stone = bmesh.new()

    # 1. Stepped multi-tier square ancient bronze seal body (镇星方印台座)
    def sq_ring(half_w, z):
        return [(-half_w, -half_w, z), (half_w, -half_w, z), (half_w, half_w, z), (-half_w, half_w, z)]

    bronze_body_sections = [
        sq_ring(0.34, -0.22),
        sq_ring(0.35, -0.13),
        sq_ring(0.31, -0.10),
        sq_ring(0.31, 0.14),
        sq_ring(0.33, 0.18),
        sq_ring(0.26, 0.27),
    ]
    _append_loft(bm_bronze, bronze_body_sections, cap_ends=True, closed_ring=True)

    # Stepped gilt lower flared molding + upper cornice molding + 4 vertical corner brackets
    _append_loft(
        bm_gilt,
        [sq_ring(0.35, -0.14), sq_ring(0.39, -0.09), sq_ring(0.38, -0.03), sq_ring(0.33, -0.01)],
        cap_ends=True,
        closed_ring=True,
    )
    _append_loft(
        bm_gilt,
        [sq_ring(0.33, 0.13), sq_ring(0.37, 0.17), sq_ring(0.35, 0.22), sq_ring(0.28, 0.25)],
        cap_ends=True,
        closed_ring=True,
    )
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            _append_box(bm_gilt, (0.075, 0.075, 0.34), location=(sx * 0.325, sy * 0.325, 0.04))

    # 2. Sculpted Arched Dragon-Handle Knob (蟠龙印钮) with open arch, serrated dorsal crest & twin dragon heads
    arch_pts = []
    arch_rads = []
    for i in range(9):
        u = i / 8.0
        ang = math.pi * (1.0 - u)  # pi -> 0
        x = 0.20 * math.cos(ang)
        z = 0.25 + 0.34 * math.sin(ang)
        arch_pts.append((x, 0.0, z))
        swell = 0.78 + 0.32 * math.sin(math.pi * u)
        arch_rads.append((0.068 * swell, 0.056 * swell))
    _append_tube_curve(bm_gilt, arch_pts, arch_rads, sides=6)

    # Twin sculpted dragon-head gripping bases at both ends of the arch
    for d_side in (-1.0, 1.0):
        _append_box(
            bm_bronze,
            (0.14, 0.13, 0.12),
            location=(d_side * 0.21, 0.0, 0.29),
            rotation=(0.0, d_side * 0.28, 0.0),
            taper=(0.75, 0.8),
        )
        # Small dragon horn crest at each end
        _append_box(
            bm_gilt,
            (0.05, 0.09, 0.09),
            location=(d_side * 0.24, 0.0, 0.36),
            rotation=(0.0, d_side * 0.45, 0.0),
            taper=(0.35, 0.55),
        )

    # Serrated 5-fin gilt dorsal dragon-spine crest riding along the arch ridge
    for k in range(5):
        u = 0.20 + 0.15 * k
        ang = math.pi * (1.0 - u)
        fx = 0.20 * math.cos(ang)
        fz = 0.25 + 0.34 * math.sin(ang) + 0.065
        _append_box(
            bm_gilt,
            (0.045, 0.036, 0.095 if k == 2 else 0.072),
            location=(fx, 0.0, fz),
            rotation=(0.0, (0.5 - u) * 1.1, 0.0),
            taper=(0.25, 0.5),
        )

    # Glowing cyan celestial pearl hovering inside the dragon-handle arch
    _append_box(bm_rune, (0.095, 0.095, 0.095), location=(0.0, 0.0, 0.40), rotation=(0.785, 0.785, 0.0))

    # 3. Vivid Glowing Cyan Rune-Grid Relief on underside stamp face & all 4 side faces
    # Underside ancient seal-script grid (outer square frame + inner cross + central glyph)
    z_stamp = -0.238
    bar_w = 0.048
    frame_half = 0.27
    # Outer square rune frame
    _append_box(bm_rune, (frame_half * 2.0 + bar_w, bar_w, 0.036), location=(0.0, frame_half, z_stamp))
    _append_box(bm_rune, (frame_half * 2.0 + bar_w, bar_w, 0.036), location=(0.0, -frame_half, z_stamp))
    _append_box(bm_rune, (bar_w, frame_half * 2.0 - bar_w, 0.036), location=(frame_half, 0.0, z_stamp))
    _append_box(bm_rune, (bar_w, frame_half * 2.0 - bar_w, 0.036), location=(-frame_half, 0.0, z_stamp))
    # Intersecting seal-script grid bars inside stamp
    _append_box(bm_rune, (frame_half * 1.85, bar_w * 0.85, 0.036), location=(0.0, 0.0, z_stamp))
    _append_box(bm_rune, (bar_w * 0.85, frame_half * 1.85, 0.036), location=(0.0, 0.0, z_stamp))
    _append_box(bm_rune, (0.20, 0.20, 0.038), location=(0.0, 0.0, z_stamp), rotation=(0.0, 0.0, 0.785))

    # 4 side face glowing cyan Daoist Bagua trigram reliefs (☰ / ☲ / ☵ / ☳)
    trigrams = [
        (True, False, True),   # Li (Fire)
        (False, True, False),  # Kan (Water)
        (True, True, True),    # Qian (Heaven)
        (False, False, True),  # Zhen (Thunder)
    ]
    for f_idx, bars in enumerate(trigrams):
        ang = f_idx * math.pi * 0.5
        ca, sa = math.cos(ang), math.sin(ang)
        for row_idx, is_solid in enumerate(bars):
            z_row = 0.018 + row_idx * 0.048
            if is_solid:
                _append_box(
                    bm_rune,
                    (0.028, 0.36, 0.022),
                    location=(0.314 * ca, 0.314 * sa, z_row),
                    rotation=(0.0, 0.0, ang),
                )
            else:
                for seg_side in (-1.0, 1.0):
                    s_off = seg_side * 0.115
                    px = 0.314 * ca - s_off * sa
                    py = 0.314 * sa + s_off * ca
                    _append_box(
                        bm_rune,
                        (0.028, 0.135, 0.022),
                        location=(px, py, z_row),
                        rotation=(0.0, 0.0, ang),
                    )

    # 4. 4 Sharp floating monolith shards orbiting the 4 corners of StarSeal
    for k in range(4):
        ang = k * math.pi * 0.5 + 0.785
        _append_ruin_shard(
            bm_stone,
            radius=0.075,
            height=0.34,
            sides=5,
            seed=30 + k,
            location=(0.66 * math.cos(ang), 0.66 * math.sin(ang), 0.03 * (1 if k % 2 == 0 else -1)),
            rotation=(0.24 * math.sin(ang), -0.24 * math.cos(ang), ang),
        )

    _finish_bmesh("StarSealBronze", bm_bronze, bronze, parent=seal, bevel_width=0.012, angle_deg=38.0)
    _finish_bmesh("StarSealGilt", bm_gilt, gilt, parent=seal, bevel_width=0.008, angle_deg=76.0)
    _finish_bmesh("StarSealRunes", bm_rune, rune_glow, parent=seal, bevel_width=0.0)
    _finish_bmesh("StarSealShards", bm_stone, stone, parent=seal, bevel_width=0.008, angle_deg=32.0)
    return seal


def build_four_arms_and_weapons(torso, mats):
    """Build four sculpted armored arms, curved halberd, ancient 戈 polearm, and Imperial Star Seal."""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    # Upper Arms (holding WeaponGe on -X / ArmUpperL and WeaponHalberd on +X / ArmUpperR)
    arm_ul = kit.make_pivot("ArmUpperL", location=(-1.42, -0.08, 1.00), rotation=(0.10, 0.24, -0.14), parent=torso)
    arm_ur = kit.make_pivot("ArmUpperR", location=(1.42, -0.08, 1.00), rotation=(0.10, -0.24, 0.14), parent=torso)

    # Lower Arms (open ritual-seal claws framing StarSeal)
    arm_ll = kit.make_pivot("ArmLowerL", location=(-0.98, -0.14, 0.22), rotation=(-0.10, 0.14, 0.16), parent=torso)
    arm_lr = kit.make_pivot("ArmLowerR", location=(0.98, -0.14, 0.22), rotation=(-0.10, -0.14, -0.16), parent=torso)

    # Upper arm local kinematic landmarks (shared seamlessly with weapon pivots so shafts sit inside clenched palms!)
    u_scale = 1.06
    p_el_ul = Vector((-0.30 * u_scale, -0.16 * u_scale, -0.78 * u_scale))
    p_wr_ul = Vector((-0.36 * u_scale, -0.96 * u_scale, -1.04 * u_scale))
    p_palm_ul = Vector((-0.34 * u_scale, -1.22 * u_scale, -1.10 * u_scale))
    rot_ge = (0.18, 0.16, -0.08)

    p_el_ur = Vector((0.30 * u_scale, -0.16 * u_scale, -0.78 * u_scale))
    p_wr_ur = Vector((0.36 * u_scale, -0.96 * u_scale, -1.04 * u_scale))
    p_palm_ur = Vector((0.34 * u_scale, -1.22 * u_scale, -1.10 * u_scale))
    rot_halberd = (0.16, -0.14, 0.06)

    _build_arm_limb(arm_ul, "ArmUpperL", -1.0, u_scale, False, p_el_ul, p_wr_ul, p_palm_ul, rot_ge, bronze, gilt, rune_glow)
    _build_arm_limb(arm_ur, "ArmUpperR", 1.0, u_scale, False, p_el_ur, p_wr_ur, p_palm_ur, rot_halberd, bronze, gilt, rune_glow)

    # Lower arm landmarks computed from exact TorsoCore-space targets framing StarSeal cleanly!
    l_scale = 0.84
    for pivot, tag, side in [(arm_ll, "ArmLowerL", -1.0), (arm_lr, "ArmLowerR", 1.0)]:
        p_mat = Matrix.Translation(pivot.location) @ pivot.rotation_euler.to_matrix().to_4x4()
        inv_p = p_mat.inverted()
        # Exact TorsoCore-space targets so elbows flare gracefully and open claws hover framing StarSeal (0, -1.52, -0.54)
        el_torso = Vector((side * 1.28, -0.48, -0.36))
        wr_torso = Vector((side * 1.08, -1.20, -0.54))
        palm_torso = Vector((side * 0.96, -1.44, -0.54))
        _build_arm_limb(
            pivot,
            tag,
            side,
            l_scale,
            True,
            inv_p @ el_torso,
            inv_p @ wr_torso,
            inv_p @ palm_torso,
            None,
            bronze,
            gilt,
            rune_glow,
        )

    # Weapons cleanly nested inside the clenched upper gauntlets + centered Imperial Star Seal
    halberd = _build_halberd(arm_ur, p_palm_ur, rot_halberd, bronze, gilt, core_glow, rune_glow)
    ge = _build_ge(arm_ul, p_palm_ul, rot_ge, bronze, gilt, core_glow, rune_glow)
    seal = _build_star_seal(torso, mats)

    return {
        "ArmUpperL": arm_ul,
        "ArmUpperR": arm_ur,
        "ArmLowerL": arm_ll,
        "ArmLowerR": arm_lr,
        "WeaponHalberd": halberd,
        "WeaponGe": ge,
        "StarSeal": seal,
    }
