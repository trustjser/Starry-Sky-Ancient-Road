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
    angle_deg=30.0,
    bevel_segments=1,
):
    """Recalculate normals, bevel only true architectural creases, and create a Blender mesh object."""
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


def _append_tube_curve(bm, points, radii, sides=6, cap_ends=True, xform=None, closed_loop=False):
    """Loft a smooth parallel-transport faceted tube along a 3D point curve."""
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

    # Initial frame
    t0 = tangents[0]
    ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    normal = t0.cross(ref).normalized()
    binormal = t0.cross(normal).normalized()

    sections = []
    for i in range(n):
        if i > 0:
            prev_t = tangents[i - 1]
            curr_t = tangents[i]
            rot_q = prev_t.rotation_difference(curr_t)
            normal = (rot_q @ normal).normalized()
            binormal = curr_t.cross(normal).normalized()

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


def _append_blade_arc(bm, inner_pts, outer_pts, thicknesses, xform=None, mid_bias=0.38):
    """Loft a 6-sided beveled diamond blade between curved inner spine and outer cutting edge."""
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
        p_in_a = p_in + side_n * (t * 0.42)
        p_in_b = p_in - side_n * (t * 0.42)
        p_mid_a = p_mid + side_n * t
        p_mid_b = p_mid - side_n * t
        p_edge_a = p_out + side_n * (t * 0.14)
        p_edge_b = p_out - side_n * (t * 0.14)
        sections.append([p_in_a, p_mid_a, p_edge_a, p_edge_b, p_mid_b, p_in_b])

    _append_loft(bm, sections, cap_ends=True, closed_ring=True, xform=xform)


def _torso_ring(rx, ry, z, recess_depth=0.0, recess_half_w=0.52, front_flat=0.90):
    """Create a 16-point sculpted torso cross-section with optional concave front chest furnace cavity."""
    pts = []
    n_pts = 16
    for i in range(n_pts):
        a = (2.0 * math.pi * i) / n_pts
        ca, sa = math.cos(a), math.sin(a)
        x = rx * ca
        y = ry * sa * (front_flat if sa < 0.0 else 1.0)
        # Carve recessed furnace chamber on -Y chest front
        if recess_depth > 0.0 and sa < -0.15 and abs(x) < recess_half_w:
            u = abs(x) / recess_half_w
            scoop = 0.5 * (1.0 + math.cos(math.pi * u))
            y += recess_depth * scoop
        pts.append((x, y, z))
    return pts


def _append_ruin_shard(bm, radius, height, sides, seed, location=(0.0, 0.0, 0.0), rotation=(0.0, 0.0, 0.0)):
    def jitter(i, k):
        return 0.78 + 0.34 * (0.5 + 0.5 * math.sin(seed * 17.3 + i * 2.7 + k * 4.1))

    levels = [
        (-height * 0.50, 0.08),
        (-height * 0.20, 0.80),
        (height * 0.18, 1.00),
        (height * 0.50, 0.18),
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


def build_torso_and_heart(root, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    torso = kit.make_pivot("TorsoCore", location=(0.0, 0.0, 0.35), parent=root)

    # 1. Hollowed Sculpted Bronze Torso Core (recessed concave front chest cavity so FurnaceHeart is 100% unclipped)
    bm_shell = bmesh.new()
    torso_profile = [
        _torso_ring(0.34, 0.26, -1.32, recess_depth=0.0),
        _torso_ring(0.58, 0.42, -0.82, recess_depth=0.04, recess_half_w=0.35),
        _torso_ring(0.86, 0.56, -0.22, recess_depth=0.14, recess_half_w=0.48),
        _torso_ring(1.18, 0.68, 0.24, recess_depth=0.52, recess_half_w=0.64),
        _torso_ring(1.36, 0.74, 0.66, recess_depth=0.62, recess_half_w=0.68),
        _torso_ring(1.32, 0.72, 1.06, recess_depth=0.40, recess_half_w=0.56),
        _torso_ring(0.84, 0.54, 1.36, recess_depth=0.06, recess_half_w=0.36),
        _torso_ring(0.42, 0.36, 1.50, recess_depth=0.0),
    ]
    _append_loft(bm_shell, torso_profile, cap_ends=True, closed_ring=True)

    # Armored bronze neck column connecting torso seamlessly into HeadCrown
    neck_profile = [
        _torso_ring(0.38, 0.34, 1.34, front_flat=0.92),
        _torso_ring(0.32, 0.30, 1.56, front_flat=0.90),
        _torso_ring(0.28, 0.28, 1.72, front_flat=0.90),
    ]
    _append_loft(bm_shell, neck_profile, cap_ends=True, closed_ring=True)
    _finish_bmesh("TorsoShell", bm_shell, bronze, parent=torso, bevel_width=0.018, angle_deg=34.0)

    # 2. Angled V-Swept Bronze Breastplates, Chest Arch, Molten Veins & 6 Inward-Curving Gilded Claw-Ribs
    bm_chest_bronze = bmesh.new()
    bm_chest_gilt = bmesh.new()
    bm_chest_glow = bmesh.new()

    for side in (-1.0, 1.0):
        # Swept multi-station sculpted pectoral armor plate (flared upper shoulder, angled V-sweep framing furnace)
        pec_stations = [
            # Lower narrow inward edge near waist/furnace base
            (0.46, -0.74, 0.16, 0.82, -0.58, 0.24, 0.12),
            # Mid lower sweep
            (0.48, -0.82, 0.46, 1.04, -0.54, 0.56, 0.16),
            # Broad upper pectoral crest
            (0.44, -0.86, 0.82, 1.24, -0.44, 0.96, 0.18),
            # Clavicle tapered shoulder bevel
            (0.38, -0.76, 1.08, 1.18, -0.34, 1.22, 0.13),
        ]
        pec_rings = []
        for ix, iy, iz, ox, oy, oz, depth in pec_stations:
            mx = 0.5 * (ix + ox)
            my = 0.5 * (iy + oy) - 0.08  # Forward faceted armor crease
            mz = 0.5 * (iz + oz)
            ring = [
                (side * ix, iy, iz),
                (side * mx, my, mz),
                (side * ox, oy, oz),
                (side * ox, oy + depth, oz),
                (side * mx, my + depth * 1.15, mz),
                (side * ix, iy + depth, iz),
            ]
            if side < 0.0:
                ring.reverse()
            pec_rings.append(ring)
        _append_loft(bm_chest_bronze, pec_rings, cap_ends=True, closed_ring=True)

        # Swept gilt V-chevron border molding crowning upper edge of pectoral
        trim_pts = [
            (side * 0.36, -0.81, 1.08),
            (side * 0.72, -0.76, 1.10),
            (side * 1.14, -0.46, 1.21),
        ]
        _append_tube_curve(bm_chest_gilt, trim_pts, [(0.06, 0.045), (0.075, 0.055), (0.05, 0.04)], sides=6)

        # Vertical inner-arch gilt guard rim framing the furnace cavity
        arch_rim_pts = [
            (side * 0.44, -0.76, 0.16),
            (side * 0.49, -0.85, 0.48),
            (side * 0.45, -0.88, 0.84),
            (side * 0.24, -0.82, 1.09),
            (0.0, -0.80, 1.17),
        ]
        _append_tube_curve(
            bm_chest_gilt,
            arch_rim_pts,
            [(0.042, 0.036), (0.052, 0.042), (0.056, 0.044), (0.052, 0.040), (0.048, 0.040)],
            sides=6,
        )

        # Recessed diagonal V-swept molten gold veins following pectoral bevel contours (no literal X-cross!)
        vein_pts = [
            (side * 0.56, -0.82, 0.28),
            (side * 0.78, -0.78, 0.54),
            (side * 1.06, -0.58, 0.88),
        ]
        _append_tube_curve(bm_chest_glow, vein_pts, [0.013, 0.019, 0.012], sides=6)

        # Parallel secondary upper-pectoral molten fissure seam
        vein2_pts = [
            (side * 0.52, -0.85, 0.62),
            (side * 0.76, -0.78, 0.84),
            (side * 1.02, -0.58, 1.02),
        ]
        _append_tube_curve(bm_chest_glow, vein2_pts, [0.011, 0.015, 0.010], sides=6)

        # 3 Inward-curving gilded claw-ribs per side (6 total) cradling FurnaceHeart
        for r_idx, (z_root, z_tip, reach_x, fwd_y) in enumerate(
            [
                (0.24, 0.30, 0.34, -0.86),
                (0.54, 0.56, 0.37, -0.92),
                (0.84, 0.80, 0.33, -0.88),
            ]
        ):
            rib_pts = [
                (side * 0.74, -0.64, z_root - 0.03),
                (side * 0.60, -0.82, z_root + 0.01),
                (side * 0.46, fwd_y, 0.5 * (z_root + z_tip)),
                (side * reach_x, fwd_y + 0.05, z_tip),
                (side * (reach_x - 0.09), fwd_y + 0.11, z_tip + 0.02),
            ]
            rib_rads = [(0.052, 0.038), (0.048, 0.036), (0.040, 0.032), (0.026, 0.022), (0.010, 0.010)]
            _append_tube_curve(bm_chest_gilt, rib_pts, rib_rads, sides=6)

    # Central sculpted bronze-and-gilt chest keystone crest capping the furnace arch
    _append_box(bm_chest_bronze, (0.34, 0.16, 0.22), location=(0.0, -0.76, 1.16), rotation=(0.18, 0.0, 0.0), taper=(0.62, 0.72))
    _append_box(bm_chest_gilt, (0.16, 0.12, 0.24), location=(0.0, -0.83, 1.18), rotation=(0.18, 0.0, 0.0), taper=(0.45, 0.65))

    _finish_bmesh("ChestPlatesBronze", bm_chest_bronze, bronze, parent=torso, bevel_width=0.016, angle_deg=38.0)
    _finish_bmesh("ChestClawRibsGilt", bm_chest_gilt, gilt, parent=torso, bevel_width=0.008, angle_deg=76.0)
    _finish_bmesh("ChestMoltenVeins", bm_chest_glow, core_glow, parent=torso, bevel_width=0.0)

    # 3. High Flared Bronze-and-Gold Collar / Gorget (护项高领) framing the neck & mask
    bm_gorget_bronze = bmesh.new()
    bm_gorget_gilt = bmesh.new()
    gorget_steps = 12
    # Sweep from front-right (-36 deg from +X -> -Y side) around the high back (+Y) to front-left (216 deg)
    a_start = math.radians(-38.0)
    a_end = math.radians(218.0)
    g_inner_bot, g_outer_bot = [], []
    g_inner_mid, g_outer_mid = [], []
    g_inner_top, g_outer_top = [], []
    g_rim_pts = []
    for i in range(gorget_steps + 1):
        u = i / gorget_steps
        a = a_start + (a_end - a_start) * u
        ca, sa = math.cos(a), math.sin(a)
        # Higher sweeping rear collar crest behind the mask (+Y side where sa > 0)
        back_boost = max(0.0, sa) ** 1.2
        z_bot = 1.26 + 0.08 * back_boost
        z_mid = 1.48 + 0.24 * back_boost
        z_top = 1.66 + 0.42 * back_boost
        r_bot = 0.54 + 0.08 * abs(ca)
        r_mid = 0.68 + 0.10 * abs(ca) + 0.06 * back_boost
        r_top = 0.86 + 0.14 * abs(ca) + 0.14 * back_boost
        thick = 0.075
        g_inner_bot.append(((r_bot - thick) * ca, (r_bot - thick) * sa, z_bot))
        g_outer_bot.append((r_bot * ca, r_bot * sa, z_bot))
        g_inner_mid.append(((r_mid - thick) * ca, (r_mid - thick) * sa, z_mid))
        g_outer_mid.append((r_mid * ca, r_mid * sa, z_mid))
        g_inner_top.append(((r_top - thick * 0.8) * ca, (r_top - thick * 0.8) * sa, z_top))
        g_outer_top.append((r_top * ca, r_top * sa, z_top))
        g_rim_pts.append((r_top * ca, r_top * sa, z_top + 0.02))

    # Build thick flared gorget wall as longitudinal 6-point cross-section stations along the arc
    gorget_sections = []
    for i in range(gorget_steps + 1):
        gorget_sections.append([
            g_inner_bot[i],
            g_outer_bot[i],
            g_outer_mid[i],
            g_outer_top[i],
            g_inner_top[i],
            g_inner_mid[i],
        ])
    _append_loft(bm_gorget_bronze, gorget_sections, cap_ends=True, closed_ring=True)

    # Flaring gilt top rim crowning the entire gorget
    rim_rads = [(0.044, 0.036) for _ in g_rim_pts]
    _append_tube_curve(bm_gorget_gilt, g_rim_pts, rim_rads, sides=6)

    # Front V-shaped throat guard plate (护喉甲) protecting the lower front of the neck
    _append_box(bm_gorget_bronze, (0.46, 0.14, 0.24), location=(0.0, -0.50, 1.38), rotation=(-0.28, 0.0, 0.0), taper=(0.68, 0.75))
    _append_box(bm_gorget_gilt, (0.34, 0.08, 0.10), location=(0.0, -0.56, 1.46), rotation=(-0.28, 0.0, 0.0), taper=(0.55, 0.75))

    _finish_bmesh("GorgetCollarBronze", bm_gorget_bronze, bronze, parent=torso, bevel_width=0.012, angle_deg=76.0)
    _finish_bmesh("GorgetCollarGilt", bm_gorget_gilt, gilt, parent=torso, bevel_width=0.008, angle_deg=76.0)

    # 4. Stacked V-Chevron Lamellar Abdomen Armor (山文甲腹片) tapering into floating stalactites
    bm_ab_bronze = bmesh.new()
    bm_ab_gilt = bmesh.new()
    bm_ab_runes = bmesh.new()

    ab_tiers = [
        (0.06, 0.94, 0.62, 0.24, 0.20),
        (-0.20, 0.84, 0.56, 0.23, 0.21),
        (-0.46, 0.73, 0.49, 0.22, 0.21),
        (-0.72, 0.62, 0.42, 0.21, 0.20),
        (-0.98, 0.50, 0.35, 0.20, 0.18),
    ]
    for tier_idx, (z_c, rx, ry, h_plate, v_dip) in enumerate(ab_tiers):
        # Build curved front-and-flank V-chevron armor plate across angle [-155 deg .. -25 deg] (-Y front)
        seg_n = 8
        a0 = math.radians(-158.0)
        a1 = math.radians(-22.0)
        plate_sections = []
        gilt_ridge = []
        for s in range(seg_n + 1):
            u = s / seg_n
            a = a0 + (a1 - a0) * u
            ca, sa = math.cos(a), math.sin(a)
            # Peak V-chevron dip right at front center (u = 0.5)
            v_factor = 1.0 - abs(2.0 * u - 1.0)
            z_off = -v_dip * (v_factor ** 1.15)
            # Slight downward flare at bottom rim so tiers shingle over each other
            r_top = 0.96
            r_bot = 1.07
            thick = 0.085
            p_in_t = ((rx * r_top - thick) * ca, (ry * r_top - thick) * sa, z_c + h_plate * 0.5 + z_off)
            p_out_t = (rx * r_top * ca, ry * r_top * sa, z_c + h_plate * 0.5 + z_off)
            p_out_b = (rx * r_bot * ca, ry * r_bot * sa, z_c - h_plate * 0.5 + z_off)
            p_in_b = ((rx * r_bot - thick) * ca, (ry * r_bot - thick) * sa, z_c - h_plate * 0.5 + z_off)
            plate_sections.append([p_in_t, p_out_t, p_out_b, p_in_b])
            gilt_ridge.append((rx * (r_bot + 0.025) * ca, ry * (r_bot + 0.025) * sa, z_c - h_plate * 0.42 + z_off))

        _append_loft(bm_ab_bronze, plate_sections, cap_ends=True, closed_ring=True)
        # Crisp V-chevron gilt lower border strip on each lamellar belt
        _append_tube_curve(bm_ab_gilt, gilt_ridge, [(0.028, 0.024) for _ in gilt_ridge], sides=5)

        # Central diamond gilt abdomen boss on upper & middle tiers
        if tier_idx in (0, 2):
            _append_box(
                bm_ab_gilt,
                (0.24 - tier_idx * 0.03, 0.11, 0.22 - tier_idx * 0.02),
                location=(0.0, -(ry * 1.05), z_c - v_dip * 0.85),
                rotation=(0.12, 0.0, 0.0),
                taper=(0.55, 0.65),
            )

    # Glowing cyan abyssal rune fissures peeking around shattered lower waist
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0 + 0.52
        _append_box(
            bm_ab_runes,
            (0.055, 0.055, 0.54),
            location=(0.44 * math.cos(ang), 0.34 * math.sin(ang), -1.06),
            rotation=(0.08 * math.sin(ang), -0.08 * math.cos(ang), ang),
            taper=(0.45, 0.45),
        )

    _finish_bmesh("AbdomenLamellarBronze", bm_ab_bronze, bronze, parent=torso, bevel_width=0.010, angle_deg=76.0)
    _finish_bmesh("AbdomenLamellarGilt", bm_ab_gilt, gilt, parent=torso, bevel_width=0.006, angle_deg=76.0)
    _finish_bmesh("WaistRuneVeins", bm_ab_runes, rune_glow, parent=torso, bevel_width=0.005, angle_deg=76.0)

    # 5. Swept Multi-Layered Winged Beast-Head Pauldrons (兽首吞肩飞甲) & Dorsal Spines
    bm_paul_bronze = bmesh.new()
    bm_paul_gilt = bmesh.new()
    bm_paul_glow = bmesh.new()

    for side in (-1.0, 1.0):
        # 3 Sweeping curved winged armor tiers arching over the shoulder
        tier_specs = [
            # (x_in, x_out, z_in, z_out, y_half, arch_h, thick, mat_is_gilt)
            (0.98, 1.76, 1.02, 0.90, 0.46, 0.16, 0.075, False),
            (1.04, 1.94, 1.20, 1.18, 0.40, 0.18, 0.068, True),
            (1.06, 2.08, 1.38, 1.56, 0.32, 0.16, 0.064, False),
        ]
        for x_in, x_out, z_in, z_out, y_half, arch_h, thick, is_gilt in tier_specs:
            target_bm = bm_paul_gilt if is_gilt else bm_paul_bronze
            wing_sections = []
            for s in range(5):
                u = s / 4.0
                # Curved sweeping wing profile
                x = side * (x_in + (x_out - x_in) * u)
                z = z_in + (z_out - z_in) * (u ** 1.25) + arch_h * math.sin(math.pi * u)
                yh = y_half * (1.0 - 0.58 * (u ** 1.4))
                y_shift = -0.06 + 0.10 * u  # Sweeps subtly back toward wingtip
                t = thick * (1.0 - 0.55 * u)
                ring = [
                    (x, y_shift - yh, z - t * 0.4),
                    (x, y_shift, z + t * 0.7),
                    (x, y_shift + yh, z - t * 0.4),
                    (x, y_shift + yh * 0.78, z - t * 1.1),
                    (x, y_shift, z - t * 0.55),
                    (x, y_shift - yh * 0.78, z - t * 1.1),
                ]
                if side < 0.0:
                    ring.reverse()
                wing_sections.append(ring)
            _append_loft(target_bm, wing_sections, cap_ends=True, closed_ring=True)

        # Chiseled Taotie Beast-Head Shoulder Mask (兽首吞肩) gripping the upper arm socket
        bx, by, bz = side * 1.38, -0.34, 1.08
        _append_box(
            bm_paul_bronze,
            (0.44, 0.30, 0.40),
            location=(bx, by, bz),
            rotation=(0.14, side * -0.26, side * 0.34),
            taper=(0.66, 0.72),
        )
        # Beast knitted gilt brow & fang rim
        _append_box(
            bm_paul_gilt,
            (0.46, 0.16, 0.11),
            location=(bx + side * 0.04, by - 0.12, bz + 0.12),
            rotation=(0.16, side * -0.28, side * 0.36),
            taper=(0.75, 0.75),
        )
        # Beast twin curved tusks flanking the arm drop
        for fang_s in (-1.0, 1.0):
            f_pts = [
                (bx + side * 0.08 + fang_s * 0.11, by - 0.08, bz - 0.12),
                (bx + side * 0.14 + fang_s * 0.13, by - 0.14, bz - 0.24),
                (bx + side * 0.12 + fang_s * 0.09, by - 0.16, bz - 0.34),
            ]
            _append_tube_curve(bm_paul_gilt, f_pts, [0.036, 0.026, 0.008], sides=5)

        # Fierce glowing beast eyes on pauldron front
        for eye_s in (-1.0, 1.0):
            _append_box(
                bm_paul_glow,
                (0.11, 0.06, 0.055),
                location=(bx + side * 0.06 + eye_s * 0.10, by - 0.14, bz + 0.03),
                rotation=(0.12, side * -0.22, side * 0.34),
            )

        # Smooth 6-station sweeping gilt shoulder horn soaring outward and upward
        sh_horn_pts = [
            (side * 1.34, -0.02, 1.38),
            (side * 1.62, -0.08, 1.50),
            (side * 1.88, -0.10, 1.66),
            (side * 2.08, -0.04, 1.86),
            (side * 2.18, 0.06, 2.08),
            (side * 2.14, 0.14, 2.24),
        ]
        sh_horn_rads = [(0.11, 0.085), (0.095, 0.075), (0.076, 0.060), (0.054, 0.042), (0.030, 0.024), (0.010, 0.010)]
        _append_tube_curve(bm_paul_gilt, sh_horn_pts, sh_horn_rads, sides=6)

    # Sculpted curved dorsal spine blades along +Y back
    for i in range(6):
        z_base = -0.78 + i * 0.42
        len_b = 0.36 + i * 0.05
        in_pts = [
            (0.0, 0.44 + i * 0.04, z_base - 0.12),
            (0.0, 0.48 + i * 0.04, z_base + 0.02),
            (0.0, 0.44 + i * 0.04, z_base + 0.16),
        ]
        out_pts = [
            (0.0, 0.44 + i * 0.04 + len_b * 0.55, z_base - 0.02),
            (0.0, 0.48 + i * 0.04 + len_b, z_base + 0.18),
            (0.0, 0.44 + i * 0.04 + len_b * 0.42, z_base + 0.24),
        ]
        target_bm = bm_paul_gilt if i % 2 == 1 else bm_paul_bronze
        _append_blade_arc(target_bm, in_pts, out_pts, [0.045, 0.065, 0.024])

    _finish_bmesh("PauldronsAndSpinesBronze", bm_paul_bronze, bronze, parent=torso, bevel_width=0.014, angle_deg=38.0)
    _finish_bmesh("PauldronsAndSpinesGilt", bm_paul_gilt, gilt, parent=torso, bevel_width=0.008, angle_deg=76.0)
    _finish_bmesh("PauldronBeastEyes", bm_paul_glow, core_glow, parent=torso, bevel_width=0.0)

    # 6. Shattered floating lower waist tassets & suspended abyssal stone stalactites
    bm_ruin_stone = bmesh.new()
    bm_ruin_bronze = bmesh.new()
    for i in range(7):
        ang = (2.0 * math.pi * i) / 7.0 + 0.22
        rad = 0.56 + (i % 2) * 0.18
        target_bm = bm_ruin_stone if i % 2 == 0 else bm_ruin_bronze
        _append_ruin_shard(
            target_bm,
            radius=0.21 + (i % 3) * 0.05,
            height=0.92 + (i % 2) * 0.34,
            sides=6,
            seed=i + 11,
            location=(rad * math.cos(ang), rad * math.sin(ang), -1.56 - (i % 3) * 0.24),
            rotation=(0.14 * math.sin(i), 0.16 * math.cos(i), ang),
        )
    # Central broken abyssal spine tail stalactite
    _append_ruin_shard(bm_ruin_stone, radius=0.31, height=1.52, sides=7, seed=99, location=(0.0, 0.04, -1.96))

    _finish_bmesh("LowerRuinShardsStone", bm_ruin_stone, stone, parent=torso, bevel_width=0.012, angle_deg=32.0)
    _finish_bmesh("LowerRuinShardsBronze", bm_ruin_bronze, bronze, parent=torso, bevel_width=0.012, angle_deg=32.0)

    # 7. Articulated FurnaceHeart brought cleanly forward (y = -0.58) inside recessed arched chest cavity
    heart = kit.make_pivot("FurnaceHeart", location=(0.0, -0.58, 0.56), parent=torso)

    # Sculpted multi-faceted octahedral/icosahedral furnace gem core
    bm_gem = bmesh.new()
    bmesh.ops.create_icosphere(bm_gem, subdivisions=1, radius=0.28)
    # Faceted vertical octahedral crystal spires emerging from the furnace core
    oct_sections = [
        [(0.0, 0.0, -0.40), (0.008, 0.0, -0.40), (0.0, 0.008, -0.40), (-0.008, 0.0, -0.40)],
        [(0.22, 0.0, 0.0), (0.0, 0.22, 0.0), (-0.22, 0.0, 0.0), (0.0, -0.22, 0.0)],
        [(0.0, 0.0, 0.40), (0.008, 0.0, 0.40), (0.0, 0.008, 0.40), (-0.008, 0.0, 0.40)],
    ]
    _append_loft(bm_gem, oct_sections, cap_ends=True, closed_ring=True)
    _finish_bmesh("FurnaceCoreGem", bm_gem, core_glow, parent=heart, bevel_width=0.008, angle_deg=32.0)

    # 3 intersecting tilted gilt armillary gimbal rings cleanly orbiting FurnaceCoreGem
    bm_gimbals = bmesh.new()
    gimbal_specs = [
        (0.36, (0.38, 0.22, 0.0), 0.028),
        (0.41, (-0.44, 0.52, 1.05), 0.026),
        (0.45, (1.08, -0.34, 0.48), 0.024),
    ]
    for rad, rot, tube_r in gimbal_specs:
        steps = 20
        ring_pts = [(rad * math.cos(2.0 * math.pi * s / steps), 0.0, rad * math.sin(2.0 * math.pi * s / steps)) for s in range(steps)]
        xform = Euler(rot, "XYZ").to_matrix().to_4x4()
        _append_tube_curve(bm_gimbals, ring_pts, [(tube_r, tube_r * 0.78) for _ in ring_pts], sides=6, xform=xform, closed_loop=True)
        # 4 cardinal gilt rivet bosses on each gimbal ring
        for c_idx in range(4):
            ca = c_idx * math.pi * 0.5
            p_boss = xform @ Vector((rad * math.cos(ca), 0.0, rad * math.sin(ca)))
            _append_box(bm_gimbals, (0.055, 0.055, 0.055), location=p_boss, rotation=rot)

    _finish_bmesh("FurnaceGimbalRings", bm_gimbals, gilt, parent=heart, bevel_width=0.005, angle_deg=76.0)

    return torso, heart


def build_head_crown(torso, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    head = kit.make_pivot("HeadCrown", location=(0.0, -0.14, 1.66), parent=torso)

    bm_head_bronze = bmesh.new()
    bm_head_gilt = bmesh.new()
    bm_head_core = bmesh.new()
    bm_head_rune = bmesh.new()

    # 1. Sculpted angular armored helmet cranium (tapered jaw, sculpted cheekbones, ridged back)
    cranium_specs = [
        (0.20, 0.24, -0.18, 0.78),
        (0.32, 0.34, 0.04, 0.76),
        (0.39, 0.40, 0.28, 0.74),
        (0.41, 0.42, 0.48, 0.78),
        (0.30, 0.34, 0.66, 0.84),
        (0.14, 0.18, 0.74, 0.90),
    ]
    cranium_sections = [_torso_ring(rx, ry, z, front_flat=ff) for rx, ry, z, ff in cranium_specs]
    _append_loft(bm_head_bronze, cranium_sections, cap_ends=True, closed_ring=True)

    # 2. Fierce Chiseled Taotie / Nuo War-Mask facing -Y
    # Angular sculpted cheek armor blades flaring outward & sweeping down to fierce jaw corners
    for side in (-1.0, 1.0):
        cheek_in = [
            (side * 0.14, -0.34, -0.12),
            (side * 0.20, -0.38, 0.06),
            (side * 0.22, -0.36, 0.22),
        ]
        cheek_out = [
            (side * 0.44, -0.22, -0.14),
            (side * 0.54, -0.18, 0.08),
            (side * 0.46, -0.20, 0.26),
        ]
        _append_blade_arc(bm_head_bronze, cheek_in, cheek_out, [0.052, 0.070, 0.048])

        # Gilt flaring cheek highlight edge
        cheek_trim = [
            (side * 0.22, -0.39, -0.10),
            (side * 0.45, -0.24, -0.06),
            (side * 0.53, -0.19, 0.10),
        ]
        _append_tube_curve(bm_head_gilt, cheek_trim, [0.024, 0.030, 0.018], sides=5)

        # Dramatic knitted gilt brow-arches sweeping down to nose bridge and flaring fiercely outward-up
        brow_pts = [
            (side * 0.04, -0.43, 0.27),
            (side * 0.15, -0.45, 0.32),
            (side * 0.30, -0.41, 0.38),
            (side * 0.44, -0.30, 0.46),
            (side * 0.52, -0.18, 0.52),
        ]
        brow_rads = [(0.042, 0.032), (0.056, 0.042), (0.052, 0.038), (0.038, 0.028), (0.014, 0.012)]
        _append_tube_curve(bm_head_gilt, brow_pts, brow_rads, sides=6)

        # Fierce slanted glowing lateral eyes set deep beneath knitted brow-arches
        eye_in = [(side * 0.08, -0.39, 0.20), (side * 0.28, -0.34, 0.26)]
        eye_out = [(side * 0.11, -0.41, 0.25), (side * 0.31, -0.35, 0.31)]
        _append_blade_arc(bm_head_core, eye_in, eye_out, [0.028, 0.024])

        # Upper bronze mask fang-plate flanking the jaw
        fang_pts = [
            (side * 0.12, -0.37, 0.05),
            (side * 0.15, -0.40, -0.05),
            (side * 0.11, -0.38, -0.14),
        ]
        _append_tube_curve(bm_head_gilt, fang_pts, [0.028, 0.024, 0.010], sides=5)

    # Dark recessed sharp nasal ridge + bronze bridge
    nasal_pts = [
        (0.0, -0.42, 0.32),
        (0.0, -0.45, 0.20),
        (0.0, -0.43, 0.08),
    ]
    _append_tube_curve(bm_head_bronze, nasal_pts, [(0.046, 0.042), (0.054, 0.048), (0.038, 0.034)], sides=6)
    _append_tube_curve(bm_head_gilt, [(0.0, -0.44, 0.31), (0.0, -0.47, 0.17)], [0.018, 0.014], sides=5)

    # Fierce angular bronze lower jaw / chiseled war-mask chin guard
    jaw_sections = [
        [(-0.08, -0.38, -0.22), (0.0, -0.44, -0.24), (0.08, -0.38, -0.22), (0.06, -0.24, -0.20), (-0.06, -0.24, -0.20)],
        [(-0.22, -0.36, -0.08), (0.0, -0.45, -0.10), (0.22, -0.36, -0.08), (0.18, -0.22, -0.06), (-0.18, -0.22, -0.06)],
        [(-0.24, -0.34, 0.05), (0.0, -0.41, 0.04), (0.24, -0.34, 0.05), (0.20, -0.22, 0.06), (-0.20, -0.22, 0.06)],
    ]
    _append_loft(bm_head_bronze, jaw_sections, cap_ends=True, closed_ring=True)
    # Gilt chin crest edge
    _append_box(bm_head_gilt, (0.16, 0.08, 0.09), location=(0.0, -0.42, -0.16), rotation=(0.24, 0.0, 0.0), taper=(0.45, 0.65))

    # Diamond-Bezeled Vertical Third Celestial Eye (天眼)
    # Raised gilt diamond bezel framing the vertical cyan gem
    bezel_pts = [
        (0.0, -0.43, 0.33),
        (0.095, -0.41, 0.46),
        (0.0, -0.42, 0.59),
        (-0.095, -0.41, 0.46),
    ]
    _append_tube_curve(bm_head_gilt, bezel_pts, [(0.022, 0.022) for _ in bezel_pts], sides=5, closed_loop=True)

    # Faceted glowing vertical Third Eye crystal inside bezel
    eye3_sections = [
        [(0.0, -0.43, 0.36), (0.008, -0.42, 0.36), (0.0, -0.41, 0.36), (-0.008, -0.42, 0.36)],
        [(0.056, -0.41, 0.46), (0.0, -0.465, 0.46), (-0.056, -0.41, 0.46), (0.0, -0.38, 0.46)],
        [(0.0, -0.43, 0.56), (0.008, -0.42, 0.56), (0.0, -0.41, 0.56), (-0.008, -0.42, 0.56)],
    ]
    _append_loft(bm_head_rune, eye3_sections, cap_ends=True, closed_ring=True)

    # 3. 6-Station Sweeping Curved Dragon Horns with Secondary Branching Rear Tine (双龙分岔巨角)
    for side in (-1.0, 1.0):
        # Ornate bronze horn-root socket collar
        _append_box(
            bm_head_bronze,
            (0.20, 0.20, 0.16),
            location=(side * 0.36, -0.04, 0.50),
            rotation=(0.15, side * -0.58, 0.0),
            taper=(0.76, 0.76),
        )
        # Main 6-station sweeping curved dragon horn
        horn_pts = [
            (side * 0.34, -0.06, 0.48),
            (side * 0.58, -0.02, 0.62),
            (side * 0.82, 0.08, 0.84),
            (side * 1.02, 0.20, 1.12),
            (side * 1.12, 0.28, 1.40),
            (side * 1.06, 0.30, 1.62),
        ]
        horn_rads = [(0.120, 0.100), (0.104, 0.088), (0.086, 0.072), (0.066, 0.056), (0.044, 0.036), (0.016, 0.016)]
        _append_tube_curve(bm_head_gilt, horn_pts, horn_rads, sides=8)

        # Secondary branching rear tine sprouting from station 3
        tine_pts = [
            (side * 0.78, 0.08, 0.82),
            (side * 0.90, 0.24, 0.96),
            (side * 0.98, 0.40, 1.14),
            (side * 0.96, 0.50, 1.32),
        ]
        tine_rads = [(0.066, 0.058), (0.050, 0.044), (0.034, 0.028), (0.014, 0.014)]
        _append_tube_curve(bm_head_gilt, tine_pts, tine_rads, sides=8)

    # 4. Tianmen Imperial Crown (冲天断冕): Tiered gilded diadem arch + 3 sharp vertical spires + winged crown fins
    diadem_steps = 10
    diadem_pts = []
    diadem_rads = []
    for i in range(diadem_steps + 1):
        u = i / diadem_steps
        a = math.radians(-168.0 + 156.0 * u)  # Wraps across front forehead & temples (-Y)
        ca, sa = math.cos(a), math.sin(a)
        center_peak = 1.0 - abs(2.0 * u - 1.0)
        z = 0.54 + 0.14 * (center_peak ** 1.3)
        r = 0.43 + 0.03 * center_peak
        diadem_pts.append((r * ca, r * sa, z))
        diadem_rads.append((0.042 + 0.016 * center_peak, 0.034 + 0.010 * center_peak))
    _append_tube_curve(bm_head_gilt, diadem_pts, diadem_rads, sides=6)

    # Bronze tiered crown base block resting behind the diadem
    _append_box(bm_head_bronze, (0.58, 0.28, 0.22), location=(0.0, -0.08, 0.68), rotation=(-0.08, 0.0, 0.0), taper=(0.76, 0.78))

    # Central Sovereign Tianmen Spire (tall multi-station tapered blade spire + glowing cyan rune slit)
    spire_c_sections = [
        [(-0.11, -0.14, 0.66), (0.0, -0.20, 0.66), (0.11, -0.14, 0.66), (0.08, -0.04, 0.66), (-0.08, -0.04, 0.66)],
        [(-0.13, -0.13, 0.96), (0.0, -0.21, 0.96), (0.13, -0.13, 0.96), (0.09, -0.03, 0.96), (-0.09, -0.03, 0.96)],
        [(-0.08, -0.11, 1.34), (0.0, -0.17, 1.34), (0.08, -0.11, 1.34), (0.06, -0.04, 1.34), (-0.06, -0.04, 1.34)],
        [(-0.012, -0.09, 1.70), (0.0, -0.12, 1.70), (0.012, -0.09, 1.70), (0.01, -0.07, 1.70), (-0.01, -0.07, 1.70)],
    ]
    _append_loft(bm_head_gilt, spire_c_sections, cap_ends=True, closed_ring=True)
    # Glowing cyan rune slit in central spire
    _append_box(bm_head_rune, (0.045, 0.06, 0.42), location=(0.0, -0.17, 1.06), taper=(0.35, 0.6))

    # Two flanking swept vertical crown spires + subtle flanking winged crown fins (冠翼)
    for side in (-1.0, 1.0):
        flank_sections = [
            [(side * 0.16, -0.13, 0.66), (side * 0.25, -0.16, 0.66), (side * 0.28, -0.06, 0.66), (side * 0.18, -0.05, 0.66)],
            [(side * 0.20, -0.11, 0.98), (side * 0.29, -0.14, 0.98), (side * 0.30, -0.05, 0.98), (side * 0.21, -0.04, 0.98)],
            [(side * 0.27, -0.08, 1.34), (side * 0.30, -0.09, 1.34), (side * 0.30, -0.06, 1.34), (side * 0.27, -0.06, 1.34)],
        ]
        if side < 0.0:
            flank_sections = [list(reversed(r)) for r in flank_sections]
        _append_loft(bm_head_bronze, flank_sections, cap_ends=True, closed_ring=True)

        # Flanking winged crown fin flaring behind the temples
        fin_in = [
            (side * 0.34, 0.02, 0.56),
            (side * 0.38, 0.06, 0.68),
            (side * 0.32, 0.08, 0.80),
        ]
        fin_out = [
            (side * 0.58, 0.18, 0.64),
            (side * 0.72, 0.28, 0.82),
            (side * 0.64, 0.34, 0.96),
        ]
        _append_blade_arc(bm_head_gilt, fin_in, fin_out, [0.024, 0.028, 0.014])

    _finish_bmesh("HeadMaskBronze", bm_head_bronze, bronze, parent=head, bevel_width=0.010, angle_deg=38.0)
    _finish_bmesh("HeadCrownGilt", bm_head_gilt, gilt, parent=head, bevel_width=0.006, angle_deg=76.0)
    _finish_bmesh("HeadEyesGlow", bm_head_core, core_glow, parent=head, bevel_width=0.0)
    _finish_bmesh("HeadThirdEyeRune", bm_head_rune, rune_glow, parent=head, bevel_width=0.0)

    return head
