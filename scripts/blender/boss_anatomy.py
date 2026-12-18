import math
import bmesh
from mathutils import Euler, Matrix, Vector
import boss_kit as kit


def _torso_ring(rx, ry, z, recess_depth=0.0, recess_half_w=0.56, front_flat=0.86, facet=0.06):
    """Create a 16-point chiseled architectural bronze torso ring with recessed front furnace vault."""
    pts = []
    n_pts = 16
    for i in range(n_pts):
        a = (2.0 * math.pi * i) / n_pts
        ca, sa = math.cos(a), math.sin(a)
        # Subtle octagonal armor beveling so torso reads as forged bronze plates, never a smooth balloon
        bevel_mod = 1.0 + facet * math.cos(4.0 * a)
        x = rx * ca * bevel_mod
        y = ry * sa * bevel_mod * (front_flat if sa < 0.0 else 1.0)
        if recess_depth > 0.0 and sa < -0.10 and abs(x) < recess_half_w:
            u = abs(x) / recess_half_w
            scoop = 0.5 * (1.0 + math.cos(math.pi * u))
            y += recess_depth * scoop
        pts.append((x, y, z))
    return pts


def build_torso_and_heart(root, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    torso = kit.make_pivot("TorsoCore", location=(0.0, 0.0, 0.38), parent=root)

    # 1. Heroic V-Tapered Chiseled Bronze Torso Core (deeply hollowed furnace vault, narrow waist, monumental chest)
    bm_shell = bmesh.new()
    torso_profile = [
        _torso_ring(0.28, 0.22, -1.24, recess_depth=0.0, facet=0.07),
        _torso_ring(0.46, 0.34, -0.78, recess_depth=0.05, recess_half_w=0.32, facet=0.07),
        _torso_ring(0.74, 0.48, -0.20, recess_depth=0.18, recess_half_w=0.46, facet=0.07),
        _torso_ring(1.16, 0.64, 0.26, recess_depth=0.60, recess_half_w=0.66, facet=0.06),
        _torso_ring(1.42, 0.72, 0.72, recess_depth=0.72, recess_half_w=0.72, facet=0.06),
        _torso_ring(1.38, 0.70, 1.12, recess_depth=0.44, recess_half_w=0.58, facet=0.06),
        _torso_ring(0.86, 0.54, 1.42, recess_depth=0.06, recess_half_w=0.34, facet=0.05),
        _torso_ring(0.42, 0.35, 1.56, recess_depth=0.0, facet=0.05),
    ]
    kit.append_loft(bm_shell, torso_profile, cap_ends=True, closed_ring=True)

    # Fluted armored bronze neck column bridging torso seamlessly into HeadCrown
    neck_profile = [
        _torso_ring(0.36, 0.32, 1.40, front_flat=0.90, facet=0.06),
        _torso_ring(0.30, 0.28, 1.62, front_flat=0.88, facet=0.06),
        _torso_ring(0.26, 0.26, 1.80, front_flat=0.88, facet=0.06),
    ]
    kit.append_loft(bm_shell, neck_profile, cap_ends=True, closed_ring=True)
    kit.finish_bmesh("TorsoShell", bm_shell, bronze, parent=torso, bevel_width=0.016, angle_deg=36.0)

    # 2. Faceted Overlapping Bronze Breastplates, Raised Shang-Zhou Relief Trim, 8 Claw-Ribs & Organic Cracks
    bm_chest_bronze = bmesh.new()
    bm_chest_gilt = bmesh.new()
    bm_chest_glow = bmesh.new()

    for side in (-1.0, 1.0):
        # Sharp multi-plane chiseled pectoral plate sweeping aggressively out into the shoulder socket
        pec_stations = [
            (0.48, -0.70, 0.14, 0.80, -0.52, 0.20, 0.13),
            (0.50, -0.82, 0.46, 1.08, -0.50, 0.56, 0.17),
            (0.46, -0.88, 0.86, 1.32, -0.40, 1.00, 0.19),
            (0.38, -0.78, 1.16, 1.26, -0.30, 1.28, 0.14),
        ]
        pec_rings = []
        for ix, iy, iz, ox, oy, oz, depth in pec_stations:
            mx = 0.5 * (ix + ox)
            my = 0.5 * (iy + oy) - 0.11  # Bold chiseled prow ridge (kills smooth potbelly glare)
            mz = 0.5 * (iz + oz)
            ring = [
                (side * ix, iy, iz),
                (side * mx, my, mz),
                (side * ox, oy, oz),
                (side * ox, oy + depth, oz),
                (side * mx, my + depth * 1.18, mz),
                (side * ix, iy + depth, iz),
            ]
            if side < 0.0:
                ring.reverse()
            pec_rings.append(ring)
        kit.append_loft(bm_chest_bronze, pec_rings, cap_ends=True, closed_ring=True)

        # Secondary lower-flank rib-plate shingling cleanly underneath the pectoral prow
        flank_stations = [
            (0.40, -0.60, -0.16, 0.78, -0.34, -0.08, 0.10),
            (0.46, -0.72, 0.14, 0.94, -0.42, 0.24, 0.12),
        ]
        flank_rings = []
        for ix, iy, iz, ox, oy, oz, depth in flank_stations:
            mx = 0.5 * (ix + ox)
            my = 0.5 * (iy + oy) - 0.06
            mz = 0.5 * (iz + oz)
            ring = [
                (side * ix, iy, iz),
                (side * mx, my, mz),
                (side * ox, oy, oz),
                (side * ox, oy + depth, oz),
                (side * mx, my + depth, mz),
                (side * ix, iy + depth, iz),
            ]
            if side < 0.0:
                ring.reverse()
            flank_rings.append(ring)
        kit.append_loft(bm_chest_bronze, flank_rings, cap_ends=True, closed_ring=True)

        # Raised Shang-Zhou bronze-gilt collarbone arch molding + inner carved relief scroll border
        trim_pts = [
            (side * 0.34, -0.82, 1.16),
            (side * 0.74, -0.79, 1.18),
            (side * 1.24, -0.44, 1.29),
        ]
        kit.append_tube_curve(bm_chest_gilt, trim_pts, [(0.056, 0.042), (0.072, 0.050), (0.046, 0.036)], sides=6)

        # Raised geometric Shang-Zhou cloud-scroll frame embossed across the pectoral face
        scroll_pts = [
            (side * 0.62, -0.84, 0.34),
            (side * 0.88, -0.78, 0.56),
            (side * 1.06, -0.66, 0.88),
            (side * 0.82, -0.82, 0.98),
            (side * 0.64, -0.89, 0.78),
            (side * 0.74, -0.86, 0.62),
        ]
        kit.append_tube_curve(bm_chest_gilt, scroll_pts, [0.024, 0.030, 0.028, 0.026, 0.024, 0.018], sides=5)

        # Heavy cathedral arch rim framing the hollowed furnace vault
        arch_rim_pts = [
            (side * 0.42, -0.72, 0.10),
            (side * 0.51, -0.86, 0.46),
            (side * 0.47, -0.90, 0.86),
            (side * 0.25, -0.84, 1.15),
            (0.0, -0.82, 1.24),
        ]
        kit.append_tube_curve(
            bm_chest_gilt,
            arch_rim_pts,
            [(0.044, 0.036), (0.056, 0.044), (0.060, 0.046), (0.052, 0.040), (0.048, 0.038)],
            sides=6,
        )

        # Delicate jagged volcanic fracture fissures nestled deep in the armor seams (NO flat neon stickers!)
        crack_pts = [
            (side * 0.58, -0.82, 0.26),
            (side * 0.72, -0.80, 0.42),
            (side * 0.68, -0.84, 0.56),
            (side * 0.88, -0.74, 0.74),
            (side * 1.04, -0.60, 0.92),
        ]
        kit.append_tube_curve(bm_chest_glow, crack_pts, [0.008, 0.013, 0.011, 0.012, 0.007], sides=5)

        # 4 sweeping inward-curving gilded bronze rib-fangs per side (8 total) caging FurnaceHeart
        for z_root, z_tip, reach_x, fwd_y in [
            (0.18, 0.24, 0.34, -0.84),
            (0.44, 0.47, 0.36, -0.94),
            (0.70, 0.69, 0.35, -0.95),
            (0.95, 0.90, 0.30, -0.88),
        ]:
            rib_pts = [
                (side * 0.78, -0.60, z_root - 0.03),
                (side * 0.62, -0.83, z_root + 0.01),
                (side * 0.48, fwd_y, 0.5 * (z_root + z_tip)),
                (side * reach_x, fwd_y + 0.06, z_tip),
                (side * (reach_x - 0.10), fwd_y + 0.15, z_tip + 0.02),
            ]
            rib_rads = [(0.048, 0.034), (0.044, 0.032), (0.036, 0.028), (0.024, 0.020), (0.008, 0.008)]
            kit.append_tube_curve(bm_chest_gilt, rib_pts, rib_rads, sides=6)

    # Central sculpted bronze-and-gilt Taotie keystone crest capping the furnace vault
    kit.append_box(bm_chest_bronze, (0.36, 0.18, 0.24), location=(0.0, -0.78, 1.24), rotation=(0.18, 0.0, 0.0), taper=(0.58, 0.70))
    kit.append_box(bm_chest_gilt, (0.16, 0.13, 0.28), location=(0.0, -0.85, 1.26), rotation=(0.18, 0.0, 0.0), taper=(0.42, 0.62))

    kit.finish_bmesh("ChestPlatesBronze", bm_chest_bronze, bronze, parent=torso, bevel_width=0.014, angle_deg=38.0)
    kit.finish_bmesh("ChestClawRibsGilt", bm_chest_gilt, gilt, parent=torso, bevel_width=0.0)
    kit.finish_bmesh("ChestMoltenVeins", bm_chest_glow, core_glow, parent=torso, bevel_width=0.0)

    # 3. Towering Sacred Bronze-and-Gold Gorget Collar (护项神领) + Twin Swept Dorsal Battle-Fin Standards
    bm_gorget_bronze = bmesh.new()
    bm_gorget_gilt = bmesh.new()
    gorget_steps = 12
    a_start = math.radians(-34.0)
    a_end = math.radians(214.0)
    g_sections = []
    g_rim_pts = []
    for i in range(gorget_steps + 1):
        u = i / gorget_steps
        a = a_start + (a_end - a_start) * u
        ca, sa = math.cos(a), math.sin(a)
        back_boost = max(0.0, sa) ** 1.15
        z_bot = 1.32 + 0.08 * back_boost
        z_mid = 1.56 + 0.28 * back_boost
        z_top = 1.76 + 0.56 * back_boost
        r_bot = 0.52 + 0.08 * abs(ca)
        r_mid = 0.68 + 0.12 * abs(ca) + 0.08 * back_boost
        r_top = 0.90 + 0.16 * abs(ca) + 0.18 * back_boost
        thick = 0.075
        g_sections.append([
            ((r_bot - thick) * ca, (r_bot - thick) * sa, z_bot),
            (r_bot * ca, r_bot * sa, z_bot),
            (r_mid * ca, r_mid * sa, z_mid),
            (r_top * ca, r_top * sa, z_top),
            ((r_top - thick * 0.75) * ca, (r_top - thick * 0.75) * sa, z_top),
            ((r_mid - thick) * ca, (r_mid - thick) * sa, z_mid),
        ])
        g_rim_pts.append((r_top * ca, r_top * sa, z_top + 0.02))
    kit.append_loft(bm_gorget_bronze, g_sections, cap_ends=True, closed_ring=True)
    kit.append_tube_curve(bm_gorget_gilt, g_rim_pts, [(0.044, 0.036) for _ in g_rim_pts], sides=6)

    # Twin soaring ancient bronze dorsal war-wings / collar standards framing the head dramatically
    for side in (-1.0, 1.0):
        std_in = [
            (side * 0.56, 0.52, 1.48),
            (side * 0.72, 0.62, 1.88),
            (side * 0.88, 0.70, 2.24),
            (side * 0.96, 0.74, 2.52),
        ]
        std_out = [
            (side * 0.94, 0.56, 1.66),
            (side * 1.24, 0.68, 2.12),
            (side * 1.38, 0.78, 2.56),
            (side * 1.22, 0.80, 2.74),
        ]
        kit.append_blade_arc(bm_gorget_bronze, std_in, std_out, [0.042, 0.048, 0.032, 0.012])
        kit.append_tube_curve(bm_gorget_gilt, std_out, [0.026, 0.032, 0.024, 0.010], sides=5)

    # Sculpted V-shaped front throat guard (护喉甲)
    kit.append_box(bm_gorget_bronze, (0.44, 0.14, 0.24), location=(0.0, -0.49, 1.46), rotation=(-0.26, 0.0, 0.0), taper=(0.64, 0.72))
    kit.append_box(bm_gorget_gilt, (0.30, 0.08, 0.10), location=(0.0, -0.55, 1.54), rotation=(-0.26, 0.0, 0.0), taper=(0.52, 0.72))

    kit.finish_bmesh("GorgetCollarBronze", bm_gorget_bronze, bronze, parent=torso, bevel_width=0.012, angle_deg=76.0)
    kit.finish_bmesh("GorgetCollarGilt", bm_gorget_gilt, gilt, parent=torso, bevel_width=0.0)

    # 4. Crisp Shingled V-Chevron Lamellar Waist Armor (山文甲腹片)
    bm_ab_bronze = bmesh.new()
    bm_ab_gilt = bmesh.new()
    bm_ab_runes = bmesh.new()

    ab_tiers = [
        (0.06, 0.88, 0.56, 0.24, 0.21),
        (-0.20, 0.76, 0.50, 0.23, 0.22),
        (-0.46, 0.64, 0.43, 0.22, 0.22),
        (-0.72, 0.54, 0.37, 0.21, 0.20),
    ]
    for tier_idx, (z_c, rx, ry, h_plate, v_dip) in enumerate(ab_tiers):
        seg_n = 8
        a0, a1 = math.radians(-156.0), math.radians(-24.0)
        plate_sections = []
        gilt_ridge = []
        for s in range(seg_n + 1):
            u = s / seg_n
            a = a0 + (a1 - a0) * u
            ca, sa = math.cos(a), math.sin(a)
            v_factor = 1.0 - abs(2.0 * u - 1.0)
            z_off = -v_dip * (v_factor ** 1.15)
            r_top, r_bot, thick = 0.96, 1.09, 0.082
            plate_sections.append([
                ((rx * r_top - thick) * ca, (ry * r_top - thick) * sa, z_c + h_plate * 0.5 + z_off),
                (rx * r_top * ca, ry * r_top * sa, z_c + h_plate * 0.5 + z_off),
                (rx * r_bot * ca, ry * r_bot * sa, z_c - h_plate * 0.5 + z_off),
                ((rx * r_bot - thick) * ca, (ry * r_bot - thick) * sa, z_c - h_plate * 0.5 + z_off),
            ])
            gilt_ridge.append((rx * (r_bot + 0.022) * ca, ry * (r_bot + 0.022) * sa, z_c - h_plate * 0.42 + z_off))
        kit.append_loft(bm_ab_bronze, plate_sections, cap_ends=True, closed_ring=True)
        kit.append_tube_curve(bm_ab_gilt, gilt_ridge, [(0.024, 0.020) for _ in gilt_ridge], sides=5)

        if tier_idx in (0, 2):
            kit.append_box(
                bm_ab_gilt,
                (0.22 - tier_idx * 0.025, 0.10, 0.22 - tier_idx * 0.02),
                location=(0.0, -(ry * 1.07), z_c - v_dip * 0.86),
                rotation=(0.14, 0.0, 0.0),
                taper=(0.48, 0.62),
            )

    # Slender hairline ancient rune veins tucked inside the lower waist fracture seam
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0 + 0.52
        kit.append_box(
            bm_ab_runes,
            (0.026, 0.028, 0.44),
            location=(0.38 * math.cos(ang), 0.30 * math.sin(ang), -0.96),
            rotation=(0.08 * math.sin(ang), -0.08 * math.cos(ang), ang),
            taper=(0.35, 0.35),
        )

    kit.finish_bmesh("AbdomenLamellarBronze", bm_ab_bronze, bronze, parent=torso, bevel_width=0.010, angle_deg=76.0)
    kit.finish_bmesh("AbdomenLamellarGilt", bm_ab_gilt, gilt, parent=torso, bevel_width=0.0)
    kit.finish_bmesh("WaistRuneVeins", bm_ab_runes, rune_glow, parent=torso, bevel_width=0.0)

    # 5. Monumental Multi-Tiered Flying-Eave Temple Pauldrons (飞檐吞肩神甲) & Dorsal Spines
    bm_paul_bronze = bmesh.new()
    bm_paul_gilt = bmesh.new()
    bm_paul_glow = bmesh.new()

    for side in (-1.0, 1.0):
        # 3 bold monumental curved temple-eave dome-pauldrons arching grandly over the shoulders
        tier_specs = [
            # (x_in, x_out, z_in, z_out, y_half, arch_h, tip_lift, thick, is_gilt)
            (0.96, 1.98, 1.06, 0.86, 0.54, 0.28, 0.16, 0.115, False),
            (1.02, 2.24, 1.26, 1.18, 0.46, 0.30, 0.26, 0.095, True),
            (1.06, 2.46, 1.44, 1.62, 0.38, 0.26, 0.36, 0.095, False),
        ]
        for x_in, x_out, z_in, z_out, y_half, arch_h, tip_lift, thick, is_gilt in tier_specs:
            target_bm = bm_paul_gilt if is_gilt else bm_paul_bronze
            wing_sections = []
            for s in range(5):
                u = s / 4.0
                x = side * (x_in + (x_out - x_in) * u)
                # Bold domed imperial shoulder curve + upturned temple-eave dragon tip
                z = z_in + (z_out - z_in) * (u ** 1.15) + arch_h * math.sin(math.pi * u) + tip_lift * (u ** 3.0)
                yh = y_half * (1.0 - 0.62 * (u ** 1.35))
                y_shift = -0.08 + 0.14 * u
                t = thick * (1.0 - 0.52 * u)
                ring = [
                    (x, y_shift - yh, z - t * 0.52),
                    (x, y_shift, z + t * 0.85),
                    (x, y_shift + yh, z - t * 0.52),
                    (x, y_shift + yh * 0.78, z - t * 1.25),
                    (x, y_shift, z - t * 0.62),
                    (x, y_shift - yh * 0.78, z - t * 1.25),
                ]
                if side < 0.0:
                    ring.reverse()
                wing_sections.append(ring)
            kit.append_loft(target_bm, wing_sections, cap_ends=True, closed_ring=True)

        # A ridge-backed lion's head caps each shoulder. Build the brow and jaw
        # in its own tilted frame so both eyes stay inset as the arm swings.
        frame = Matrix.Translation((side * 1.55, -0.44, 1.08)) @ Euler(
            (-0.08, -side * 0.16, side * 0.33), 'XYZ'
        ).to_matrix().to_4x4()
        profile = [
            (-0.38, 0.12, 0.12), (-0.29, 0.29, 0.21),
            (-0.04, 0.45, 0.28), (0.17, 0.49, 0.27),
            (0.37, 0.33, 0.22), (0.45, 0.14, 0.13),
        ]
        kit.append_loft(bm_paul_bronze, [
            _torso_ring(rx, ry, z, front_flat=0.97) for z, rx, ry in profile
        ], xform=frame)
        for s in (-1, 1):
            def strand(bm, path, r):
                pts = [(s * x, y, z) for x, y, z in path]
                kit.append_tube_curve(bm, pts, r, sides=5, xform=frame)

            strand(bm_paul_gilt, [
                (0, -.31, .115), (.105, -.32, .138), (.24, -.29, .222),
                (.39, -.20, .265), (.52, -.14, .38)
            ], [.04, .066, .067, .054, .009])
            strand(bm_paul_glow, [
                (.068, -.31, .064), (.157, -.311, .073), (.29, -.237, .149)
            ], [.008, .021, .007])
            strand(bm_paul_gilt, [
                (.135, -.335, -.067), (.28, -.27, -.005), (.40, -.2, .094),
                (.395, -.171, -.02), (.31, -.225, -.103)
            ], [.028, .036, .037, .026, .01])
            strand(bm_paul_gilt, [
                (.14, -.33, -.125), (.176, -.359, -.231),
                (.185, -.346, -.31), (.12, -.296, -.445)
            ], [.06, .05, .039, .005])
            strand(bm_paul_bronze, [
                (.23, -.19, .195), (.35, -.144, .31),
                (.405, -.123, .46), (.38, -.11, .59)
            ], [.122, .115, .073, .009])
        kit.append_tube_curve(bm_paul_gilt, [(0, -.235, .348), (0, -.335, .17),
            (0, -.36, -.005), (0, -.402, -.09), (0, -.393, -.155)],
            [.012, .044, .065, (.082, .14), .036], sides=6, xform=frame)

        # Three overlapping scalloped plates wrap down behind the mask.
        for i in range(3):
            x, z = 1.62 + .084 * i, 1.34 - .213 * i
            inner = [(side * x, -.33, z), (side * (x + .25), -.14, z + .02),
                     (side * (x + .49), .12, z + .16)]
            outer = [(side * (x + .18), -.39, z - .35),
                     (side * (x + .52), -.22, z - .21),
                     (side * (x + .64), .10, z + .19)]
            kit.append_blade_arc(bm_paul_bronze, inner, outer, [.08, .124, .035])
            kit.append_tube_curve(bm_paul_gilt, outer, [.031, .035, .015], sides=5)

        # Soaring fluted gilt shoulder dragon-horn curling grandly skyward
        sh_horn_pts = [
            (side * 1.40, -0.02, 1.44),
            (side * 1.76, -0.08, 1.58),
            (side * 2.10, -0.08, 1.80),
            (side * 2.34, 0.02, 2.08),
            (side * 2.42, 0.12, 2.36),
            (side * 2.32, 0.18, 2.56),
        ]
        sh_horn_rads = [(0.115, 0.088), (0.098, 0.076), (0.078, 0.062), (0.056, 0.044), (0.032, 0.026), (0.010, 0.010)]
        kit.append_tube_curve(bm_paul_gilt, sh_horn_pts, sh_horn_rads, sides=6, flute_amp=0.10, flute_freq=3)

    # Swept bronze dorsal spine blades along +Y back
    for i in range(6):
        z_base = -0.74 + i * 0.44
        len_b = 0.38 + i * 0.06
        in_pts = [
            (0.0, 0.42 + i * 0.04, z_base - 0.12),
            (0.0, 0.46 + i * 0.04, z_base + 0.02),
            (0.0, 0.42 + i * 0.04, z_base + 0.16),
        ]
        out_pts = [
            (0.0, 0.42 + i * 0.04 + len_b * 0.55, z_base - 0.02),
            (0.0, 0.46 + i * 0.04 + len_b, z_base + 0.18),
            (0.0, 0.42 + i * 0.04 + len_b * 0.42, z_base + 0.26),
        ]
        kit.append_blade_arc(bm_paul_gilt if i % 2 == 1 else bm_paul_bronze, in_pts, out_pts, [0.042, 0.060, 0.022])

    kit.finish_bmesh("PauldronsAndSpinesBronze", bm_paul_bronze, bronze, parent=torso, bevel_width=0.014, angle_deg=70.0)
    kit.finish_bmesh("PauldronsAndSpinesGilt", bm_paul_gilt, gilt, parent=torso, bevel_width=0.0)
    kit.finish_bmesh("PauldronBeastEyes", bm_paul_glow, core_glow, parent=torso, bevel_width=0.0)

    # 6. Articulated SpineLower Child Pivot: Flared Shattered Bronze War-Skirt, Broken Chains & Obsidian Monoliths
    spine_lower = kit.make_pivot("SpineLower", location=(0.0, 0.0, -0.84), parent=torso)

    bm_skirt_bronze = bmesh.new()
    bm_skirt_gilt = bmesh.new()
    bm_ruin_stone = bmesh.new()
    bm_ruin_glow = bmesh.new()

    # 6 dramatic flaring bronze tasset war-skirt panels (山文碎裂战裙甲片) replacing crude dangling rocks!
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0 - math.pi * 0.5
        ca, sa = math.cos(ang), math.sin(ang)
        is_front_back = i in (0, 3)
        panel_w = 0.40 if is_front_back else 0.34
        panel_h = 0.96 if is_front_back else 0.84
        r0 = 0.50
        r1 = 0.78 if is_front_back else 0.72
        tx, ty = -sa, ca  # Tangent vector
        # Sculpted tapered armor skirt tasset flaring outward as it hangs
        t_sections = []
        for s_idx, (u, rad_u, w_sc, thick_u) in enumerate([
            (0.0, r0, 0.85, 0.065),
            (0.35, r0 + (r1 - r0) * 0.42, 1.00, 0.060),
            (0.75, r0 + (r1 - r0) * 0.85, 0.82, 0.048),
            (1.0, r1 + 0.06, 0.22, 0.020),
        ]):
            z = 0.14 - panel_h * u
            hw = panel_w * 0.5 * w_sc
            cx, cy = rad_u * ca, rad_u * sa
            ring = [
                (cx - tx * hw, cy - ty * hw, z),
                (cx + ca * 0.04, cy + sa * 0.04, z),
                (cx + tx * hw, cy + ty * hw, z),
                (cx + tx * hw * 0.85 - ca * thick_u, cy + ty * hw * 0.85 - sa * thick_u, z),
                (cx - tx * hw * 0.85 - ca * thick_u, cy - ty * hw * 0.85 - sa * thick_u, z),
            ]
            t_sections.append(ring)
        kit.append_loft(bm_skirt_bronze, t_sections, cap_ends=True, closed_ring=True)

        # Raised gilt vertical crest spine & flared lower chevron rim on each tasset panel
        kit.append_tube_curve(
            bm_skirt_gilt,
            [
                ((r0 + 0.03) * ca, (r0 + 0.03) * sa, 0.10),
                ((r0 + (r1 - r0) * 0.55 + 0.04) * ca, (r0 + (r1 - r0) * 0.55 + 0.04) * sa, 0.14 - panel_h * 0.52),
                ((r1 + 0.06) * ca, (r1 + 0.06) * sa, 0.14 - panel_h * 0.96),
            ],
            [0.024, 0.030, 0.012],
            sides=5,
        )

    # Outward sweeping pleats silhouette the waist against the black stone tail.
    for side in (-1, 1):
        for i in range(3):
            dx = i * .235
            dz = i * .195
            y = -.698 + i * .204
            inner = [
                (side*(.22+dx*.45), y, .02), (side*(.32+dx), y-.05, -.52),
                (side*(.44+dx*1.26), y+.08, -1.23+dz),
                (side*(.76+dx*1.5), y+.24, -1.98+dz)
            ]
            outer = [
                (side*(.52+dx*.45), y+.16, .14), (side*(.81+dx), y-.02, -.40),
                (side*(.88+dx*1.31), y+.08, -1.15+dz),
                (side*(.77+dx*1.5), y+.245, -1.98+dz)
            ]
            kit.append_blade_arc(bm_skirt_bronze, inner, outer, [.047,.109,.076,.009])
            kit.append_tube_curve(bm_skirt_gilt, outer, [.024,.037,.022,.007], sides=5)
            kit.append_tube_curve(bm_skirt_gilt, [
                inner[1], (side*(.61+dx*1.15), y-.117, -.968+dz*.5), outer[1]
            ], [.019,.033,.017], sides=5)

    # 2 symmetrically paired front hanging forged antique-gilt bronze chains flanking the war-skirt
    for ang_deg in (-132.0, -48.0):
        ang = math.radians(ang_deg)
        ca, sa = math.cos(ang), math.sin(ang)
        kit.append_chain_strand(
            bm_skirt_gilt,
            start=(0.56 * ca, 0.48 * sa, -0.16),
            end=(0.76 * ca, 0.64 * sa, -1.32),
            links=5,
            link_w=0.062,
            wire_r=0.016,
            sag=0.05,
        )

    # Slender jagged obsidian-basalt monolithic spires descending cleanly beneath the war-skirt
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0 + 0.30
        rad = 0.54 + (i % 2) * 0.22
        kit.append_ruin_shard(
            bm_ruin_stone,
            radius=0.14 + (i % 3) * 0.035,
            height=1.08 + (i % 2) * 0.38,
            sides=5,
            seed=i + 17,
            location=(rad * math.cos(ang), rad * math.sin(ang), -0.96 - (i % 3) * 0.24),
            rotation=(0.14 * math.sin(i), 0.16 * math.cos(i), ang),
        )
    # Central razor-tapered shattered obsidian-bronze spine monolith
    kit.append_ruin_shard(bm_ruin_stone, radius=0.22, height=1.82, sides=6, seed=99, location=(0.0, 0.04, -1.28))
    # Subtle inner glowing lava fissure deep inside the shattered spine core
    kit.append_box(bm_ruin_glow, (0.04, 0.04, 0.72), location=(0.0, -0.14, -0.82), taper=(0.25, 0.25))

    kit.finish_bmesh("LowerRuinShardsBronze", bm_skirt_bronze, bronze, parent=spine_lower, bevel_width=0.0)
    kit.finish_bmesh("LowerWarSkirtGilt", bm_skirt_gilt, gilt, parent=spine_lower, bevel_width=0.0)
    kit.finish_bmesh("LowerRuinShardsStone", bm_ruin_stone, stone, parent=spine_lower, bevel_width=0.0)
    kit.finish_bmesh("LowerSpineFissure", bm_ruin_glow, core_glow, parent=spine_lower, bevel_width=0.0)

    # 7. Multi-Layered Caged Celestial Star-Furnace (FurnaceHeart) nested deep inside the chest vault
    heart = kit.make_pivot("FurnaceHeart", location=(0.0, -0.56, 0.58), parent=torso)

    # Compact blazing faceted solar star-crystal core (smaller & richer so it burns INSIDE the cage instead of blowing out!)
    bm_gem = bmesh.new()
    bmesh.ops.create_icosphere(bm_gem, subdivisions=1, radius=0.19)
    oct_sections = [
        [(0.010, 0.0, -0.34), (0.0, 0.010, -0.34), (-0.010, 0.0, -0.34), (0.0, -0.010, -0.34)],
        [(0.16, 0.0, 0.0), (0.0, 0.16, 0.0), (-0.16, 0.0, 0.0), (0.0, -0.16, 0.0)],
        [(0.010, 0.0, 0.34), (0.0, 0.010, 0.34), (-0.010, 0.0, 0.34), (0.0, -0.010, 0.34)],
    ]
    kit.append_loft(bm_gem, oct_sections, cap_ends=True, closed_ring=True)
    kit.finish_bmesh("FurnaceCoreGem", bm_gem, core_glow, parent=heart, bevel_width=0.004, angle_deg=34.0)

    # Dark bronze outer containment cage ribs framing the inner star-core for dramatic high-contrast silhouette!
    bm_cage = bmesh.new()
    for c_ang in (0.0, math.pi / 3.0, 2.0 * math.pi / 3.0):
        steps = 12
        rad = 0.29
        c_pts = [(rad * math.cos(2.0 * math.pi * s / steps), 0.0, rad * math.sin(2.0 * math.pi * s / steps)) for s in range(steps)]
        xf = Euler((0.25, c_ang, 0.18), "XYZ").to_matrix().to_4x4()
        kit.append_tube_curve(bm_cage, c_pts, [(0.022, 0.018)] * steps, sides=4, xform=xf, closed_loop=True)
    kit.finish_bmesh("FurnaceCageBronze", bm_cage, bronze, parent=heart, bevel_width=0.0)

    # 3 crisp interlocking gilded armillary gimbal rings with sharp meridian spikes
    bm_gimbals = bmesh.new()
    gimbal_specs = [
        (0.36, (0.36, 0.24, 0.0), 0.024),
        (0.42, (-0.48, 0.54, 1.05), 0.022),
        (0.47, (1.10, -0.34, 0.46), 0.020),
    ]
    for rad, rot, tube_r in gimbal_specs:
        steps = 14
        ring_pts = [(rad * math.cos(2.0 * math.pi * s / steps), 0.0, rad * math.sin(2.0 * math.pi * s / steps)) for s in range(steps)]
        xform = Euler(rot, "XYZ").to_matrix().to_4x4()
        kit.append_tube_curve(bm_gimbals, ring_pts, [(tube_r, tube_r * 0.72) for _ in ring_pts], sides=5, xform=xform, closed_loop=True)
        for c_idx in range(4):
            ca = c_idx * math.pi * 0.5
            p_boss = xform @ Vector(((rad + 0.03) * math.cos(ca), 0.0, (rad + 0.03) * math.sin(ca)))
            kit.append_box(bm_gimbals, (0.048, 0.048, 0.068), location=p_boss, rotation=rot, taper=(0.35, 0.35))

    kit.finish_bmesh("FurnaceGimbalRings", bm_gimbals, gilt, parent=heart, bevel_width=0.0)

    return torso, heart


def build_head_crown(torso, mats):
    """Build a solemn, elongated Sanxingdui / Shang-Zhou bronze deity mask & soaring Tianmen pagoda crown."""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    head = kit.make_pivot("HeadCrown", location=(0.0, -0.245, 1.78), parent=torso)

    bm_head_bronze = bmesh.new()
    bm_head_gilt = bmesh.new()
    bm_head_core = bmesh.new()
    bm_head_rune = bmesh.new()

    # 1. Gaunt, majestic angular deity cranium (taller & nobler than a boxy robot helmet)
    cranium_specs = [
        (0.20, 0.24, -0.22, 0.76),
        (0.32, 0.35, 0.02, 0.74),
        (0.41, 0.42, 0.30, 0.72),
        (0.44, 0.44, 0.54, 0.76),
        (0.32, 0.36, 0.74, 0.82),
        (0.15, 0.19, 0.84, 0.88),
    ]
    cranium_sections = [_torso_ring(rx, ry, z, front_flat=ff, facet=0.07) for rx, ry, z, ff in cranium_specs]
    kit.append_loft(bm_head_bronze, cranium_sections, cap_ends=True, closed_ring=True)

    # 2. Solemn Chiseled Sanxingdui / Shang-Zhou War-Mask facing -Y
    for side in (-1.0, 1.0):
        # Sweeping high Sanxingdui bronze temple cheek-wings (青铜面具展翼颊甲)
        cheek_in = [
            (side * 0.14, -0.36, -0.16),
            (side * 0.21, -0.40, 0.06),
            (side * 0.24, -0.38, 0.26),
        ]
        cheek_out = [
            (side * 0.46, -0.20, -0.14),
            (side * 0.64, -0.12, 0.14),
            (side * 0.56, -0.14, 0.36),
        ]
        kit.append_blade_arc(bm_head_bronze, cheek_in, cheek_out, [0.050, 0.068, 0.044])

        # Gilded Shang-Zhou cheekbone scroll trim
        cheek_trim = [
            (side * 0.20, -0.41, -0.12),
            (side * 0.48, -0.22, -0.02),
            (side * 0.62, -0.13, 0.18),
        ]
        kit.append_tube_curve(bm_head_gilt, cheek_trim, [0.022, 0.028, 0.016], sides=5)

        # Towering fierce knitted bronze-gilt brow ridges overhanging deep shadowed eye-caverns
        brow_pts = [
            (side * 0.04, -0.47, 0.28),
            (side * 0.17, -0.49, 0.34),
            (side * 0.34, -0.44, 0.42),
            (side * 0.50, -0.30, 0.52),
            (side * 0.60, -0.16, 0.58),
        ]
        brow_rads = [(0.044, 0.036), (0.058, 0.046), (0.054, 0.040), (0.038, 0.028), (0.014, 0.012)]
        kit.append_tube_curve(bm_head_gilt, brow_pts, brow_rads, sides=6)

        # Razor-sharp narrow slanted molten eye-slits deep under the overhanging brow (ancient terror, zero cartoon blocks!)
        eye_in = [(side * 0.068, -0.453, 0.208), (side * 0.336, -0.393, 0.29)]
        eye_out = [(side * 0.10, -0.457, 0.255), (side * 0.364, -0.388, 0.356)]
        kit.append_blade_arc(bm_head_core, eye_in, eye_out, [0.016, 0.014])

        # Ceremonial bronze mask fangs flanking the solemn jaw
        fang_pts = [
            (side * 0.13, -0.38, 0.04),
            (side * 0.16, -0.42, -0.08),
            (side * 0.11, -0.40, -0.18),
        ]
        kit.append_tube_curve(bm_head_gilt, fang_pts, [0.026, 0.022, 0.008], sides=5)

        # Mask lacings follow the cheekbone, then roll under the chin.
        kit.append_tube_curve(bm_head_gilt, [
            (side*.043,-.487,.183), (side*.137,-.452,.125),
            (side*.31,-.416,.16), (side*.464,-.297,.30),
            (side*.476,-.247,.218), (side*.335,-.376,.052),
            (side*.278,-.411,.091)
        ], [.012,.023,.03,.018,.02,.022,.012], sides=5)
        kit.append_tube_curve(bm_head_gilt, [
            (side*.54,-.163,.26), (side*.525,-.241,.10),
            (side*.379,-.329,-.046), (side*.236,-.427,-.09),
            (side*.128,-.444,-.246), (0,-.469,-.36)
        ], [.011,.025,.024,.018,.021,.007], sides=5)
        kit.append_blade_arc(bm_head_bronze,
            [(side*.036,-.469,.083), (side*.11,-.439,.06),
             (side*.206,-.412,.106), (side*.285,-.36,.144)],
            [(side*.016,-.534,.048), (side*.099,-.51,-.024),
             (side*.154,-.495,-.114), (side*.218,-.471,-.221)],
            [.045,.058,.041,.012])
        # Polished inlaid ridges between the outer crest and recessed third eye.
        kit.append_tube_curve(bm_head_gilt, [
            (side*.045,-.471,.612), (side*.153,-.445,.47),
            (side*.31,-.398,.522), (side*.4,-.302,.586)
        ], [.018,.024,.023,.013], sides=5)

        # Twin swept ear feathers stand clear of the cheek trim.
        for i in range(2):
            z = .105 + i*.166
            inner = [(side*.345,-.18,z), (side*.56,-.121,z+.04),
                     (side*.734,.0,z+.127), (side*.906,.08,z+.35)]
            outer = [(side*.395,-.166,z+.184), (side*.609,-.125,z+.218),
                     (side*.775,.03,z+.237), (side*.914,.08,z+.355)]
            kit.append_blade_arc(bm_head_bronze, inner, outer, [.058,.076,.047,.005])
            kit.append_tube_curve(bm_head_gilt, inner, [.035,.026,.023,.007], sides=5)

    # Sharp architectural bronze nasal ridge + gilt midline crest
    nasal_pts = [(0.0, -0.44, 0.36), (0.0, -0.49, 0.22), (0.0, -0.45, 0.06)]
    kit.append_tube_curve(bm_head_bronze, nasal_pts, [(0.044, 0.044), (0.056, 0.052), (0.036, 0.034)], sides=6)
    kit.append_tube_curve(bm_head_gilt, [(0.0, -0.47, 0.35), (0.0, -0.51, 0.18)], [0.018, 0.014], sides=5)

    # Stern chiseled bronze ritual war-jaw + pointed goatee chin-fin (镇魂颌甲)
    jaw_sections = [
        [(-0.07, -0.38, -0.30), (0.0, -0.46, -0.34), (0.07, -0.38, -0.30), (0.05, -0.25, -0.26), (-0.05, -0.25, -0.26)],
        [(-0.22, -0.38, -0.10), (0.0, -0.47, -0.12), (0.22, -0.38, -0.10), (0.18, -0.22, -0.08), (-0.18, -0.22, -0.08)],
        [(-0.25, -0.35, 0.06), (0.0, -0.42, 0.05), (0.25, -0.35, 0.06), (0.21, -0.22, 0.07), (-0.21, -0.22, 0.07)],
    ]
    kit.append_loft(bm_head_bronze, jaw_sections, cap_ends=True, closed_ring=True)
    kit.append_box(bm_head_gilt, (0.14, 0.08, 0.14), location=(0.0, -0.44, -0.22), rotation=(0.22, 0.0, 0.0), taper=(0.35, 0.55))

    # Slender Diamond-Bezeled Vertical Celestial Third Eye (天眼)
    bezel_pts = [
        (0.0, -0.45, 0.36),
        (0.085, -0.43, 0.50),
        (0.0, -0.44, 0.64),
        (-0.085, -0.43, 0.50),
    ]
    kit.append_tube_curve(bm_head_gilt, bezel_pts, [(0.020, 0.020) for _ in bezel_pts], sides=5, closed_loop=True)

    eye3_sections = [
        [(0.006, -0.44, 0.39), (0.0, -0.434, 0.39), (-0.006, -0.44, 0.39), (0.0, -0.446, 0.39)],
        [(0.044, -0.43, 0.50), (0.0, -0.40, 0.50), (-0.044, -0.43, 0.50), (0.0, -0.475, 0.50)],
        [(0.006, -0.44, 0.61), (0.0, -0.434, 0.61), (-0.006, -0.44, 0.61), (0.0, -0.446, 0.61)],
    ]
    kit.append_loft(bm_head_rune, eye3_sections, cap_ends=True, closed_ring=True)

    # 3. Sculpted Fluted Ancient Dragon Horns (双龙分岔巨角) sweeping grandly upward and back (NOT thin antennae!)
    for side in (-1.0, 1.0):
        kit.append_box(
            bm_head_bronze,
            (0.22, 0.22, 0.18),
            location=(side * 0.38, -0.02, 0.56),
            rotation=(0.14, side * -0.52, 0.0),
            taper=(0.74, 0.74),
        )
        # Boldly proportioned fluted dragon horn arching upward and framing the pagoda crown
        horn_pts = [
            (side * 0.36, -0.04, 0.54),
            (side * 0.62, 0.02, 0.72),
            (side * 0.84, 0.12, 1.00),
            (side * 0.96, 0.22, 1.34),
            (side * 0.94, 0.28, 1.68),
            (side * 0.80, 0.26, 1.94),
        ]
        horn_rads = [(0.132, 0.106), (0.112, 0.092), (0.090, 0.074), (0.068, 0.056), (0.044, 0.036), (0.014, 0.014)]
        kit.append_tube_curve(bm_head_gilt, horn_pts, horn_rads, sides=8, flute_amp=0.11, flute_freq=4)

        # Branching rear dragon tine
        tine_pts = [
            (side * 0.80, 0.12, 0.98),
            (side * 0.96, 0.28, 1.14),
            (side * 1.06, 0.44, 1.36),
            (side * 1.02, 0.54, 1.56),
        ]
        tine_rads = [(0.066, 0.056), (0.050, 0.042), (0.032, 0.026), (0.012, 0.012)]
        kit.append_tube_curve(bm_head_gilt, tine_pts, tine_rads, sides=6)

        # Long rear tines read separately from the main silhouette in profile.
        kit.append_tube_curve(bm_head_bronze, [
            (side*.43,-.05,.63), (side*.76,-.006,.79),
            (side*1.025,.094,1.076), (side*1.15,.117,1.38),
            (side*1.09,.16,1.62)
        ], [.145,.126,.106,.058,.007], sides=7)
        for j in range(2):
            z = .07*j
            kit.append_tube_curve(bm_head_gilt, [
                (side*(.522+z),-.009,.689+z), (side*(.558+z),.002,.722+z),
            ], [.167-z*.25,.166-z*.25], sides=8)

    # 4. Towering Imperial Tianmen Pagoda Crown (天门神冕): Tiered diadem + Twin Heavenly Gate Pillars + Central Spire
    diadem_steps = 10
    diadem_pts, diadem_rads = [], []
    for i in range(diadem_steps + 1):
        u = i / diadem_steps
        a = math.radians(-168.0 + 156.0 * u)
        ca, sa = math.cos(a), math.sin(a)
        center_peak = 1.0 - abs(2.0 * u - 1.0)
        z = 0.58 + 0.16 * (center_peak ** 1.3)
        r = 0.46 + 0.035 * center_peak
        diadem_pts.append((r * ca, r * sa, z))
        diadem_rads.append((0.044 + 0.018 * center_peak, 0.036 + 0.012 * center_peak))
    kit.append_tube_curve(bm_head_gilt, diadem_pts, diadem_rads, sides=6)

    # Tiered architectural bronze pagoda crown pediment + gracefully arched flying-eave diadem crest
    kit.append_box(bm_head_bronze, (0.58, 0.28, 0.22), location=(0.0, -0.08, 0.74), rotation=(-0.06, 0.0, 0.0), taper=(0.72, 0.76))
    eave_pts = [
        (-0.50, -0.12, 0.98),
        (-0.28, -0.16, 0.86),
        (0.0, -0.19, 0.92),
        (0.28, -0.16, 0.86),
        (0.50, -0.12, 0.98),
    ]
    kit.append_tube_curve(bm_head_gilt, eave_pts, [0.022, 0.040, 0.052, 0.040, 0.022], sides=5)

    # Central Sovereign Tianmen Spire with recessed hairline rune channel
    spire_c_sections = [
        [(-0.12, -0.14, 0.78), (0.0, -0.22, 0.78), (0.12, -0.14, 0.78), (0.09, -0.04, 0.78), (-0.09, -0.04, 0.78)],
        [(-0.14, -0.13, 1.12), (0.0, -0.22, 1.12), (0.14, -0.13, 1.12), (0.10, -0.03, 1.12), (-0.10, -0.03, 1.12)],
        [(-0.08, -0.11, 1.54), (0.0, -0.18, 1.54), (0.08, -0.11, 1.54), (0.06, -0.04, 1.54), (-0.06, -0.04, 1.54)],
        [(-0.010, -0.09, 1.98), (0.0, -0.12, 1.98), (0.010, -0.09, 1.98), (0.008, -0.07, 1.98), (-0.008, -0.07, 1.98)],
    ]
    kit.append_loft(bm_head_gilt, spire_c_sections, cap_ends=True, closed_ring=True)
    kit.append_box(bm_head_rune, (0.026, 0.045, 0.44), location=(0.0, -0.18, 1.24), taper=(0.30, 0.55))

    # Twin flanking Tianmen Gate Pillars + soaring winged crown fins
    for side in (-1.0, 1.0):
        flank_sections = [
            [(side * 0.18, -0.13, 0.80), (side * 0.28, -0.16, 0.80), (side * 0.31, -0.06, 0.80), (side * 0.20, -0.05, 0.80)],
            [(side * 0.22, -0.11, 1.18), (side * 0.33, -0.14, 1.18), (side * 0.34, -0.05, 1.18), (side * 0.24, -0.04, 1.18)],
            [(side * 0.31, -0.08, 1.56), (side * 0.34, -0.09, 1.56), (side * 0.34, -0.06, 1.56), (side * 0.31, -0.06, 1.56)],
        ]
        if side < 0.0:
            flank_sections = [list(reversed(r)) for r in flank_sections]
        kit.append_loft(bm_head_bronze, flank_sections, cap_ends=True, closed_ring=True)

        fin_in = [(side * 0.36, 0.04, 0.62), (side * 0.40, 0.08, 0.78), (side * 0.34, 0.10, 0.94)]
        fin_out = [(side * 0.64, 0.20, 0.72), (side * 0.82, 0.32, 0.96), (side * 0.70, 0.38, 1.14)]
        kit.append_blade_arc(bm_head_gilt, fin_in, fin_out, [0.024, 0.028, 0.012])

    # Fan of cast crown plates with a single narrow inlay beneath each blade.
    for side in (-1, 1):
        for i in range(2):
            w = .20 + i*.186
            h = 1.62 - i*.24
            inner = [(side*(w-.153),-.18,.84), (side*(w-.107),-.183,1.087),
                     (side*(w+.092),-.124,h)]
            outer = [(side*w,-.135,.84), (side*(w+.108),-.114,1.135),
                     (side*(w+.104),-.11,h)]
            kit.append_blade_arc(bm_head_bronze, inner, outer, [.038,.077,.005])
            kit.append_tube_curve(bm_head_gilt, [
                (side*(w-.053),-.196,.958), (side*(w-.044),-.234,1.123),
                (side*(w+.095),-.121,h)
            ], [.012,.024,.005], sides=5)
        # Beaded lower lamellae behind the cheek.
        for j in range(3):
            x, y = .44+j*.066, -.13+j*.095
            kit.append_tube_curve(bm_head_bronze, [(side*x,y,.185), (side*(x+.03),y,-.142),
                                  (side*(x-.013),y,-.386+j*.063)], [.085,.071,.025], sides=5)
            kit.append_tube_curve(bm_head_gilt, [(side*(x-.003),y,-.297+j*.063),
                                  (side*(x-.017),y,-.348+j*.063)], [.045,.039], sides=5)

    # Lift the mask and broaden the forehead without elongating the crown.
    for part in (bm_head_bronze, bm_head_gilt, bm_head_core, bm_head_rune):
        for vert in part.verts:
            vert.co.x *= 1.14
            vert.co.z *= 1.11 if vert.co.z <= .6 else 1.0 + .066 / vert.co.z
    kit.finish_bmesh("HeadMaskBronze", bm_head_bronze, bronze, parent=head, bevel_width=0.010, angle_deg=42.0)
    kit.finish_bmesh("HeadCrownGilt", bm_head_gilt, gilt, parent=head, bevel_width=0.0)
    kit.finish_bmesh("HeadEyesGlow", bm_head_core, core_glow, parent=head, bevel_width=0.0)
    kit.finish_bmesh("HeadThirdEyeRune", bm_head_rune, rune_glow, parent=head, bevel_width=0.0)

    return head
