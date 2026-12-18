import math
import bmesh
import boss_kit as kit


def _octagonal_ring(rx, ry, z, front_flatten=0.88):
    pts = []
    for i in range(12):
        a = (2.0 * math.pi * i) / 12.0
        ca, sa = math.cos(a), math.sin(a)
        y_scale = front_flatten if sa < 0 else 1.0
        pts.append((rx * ca, ry * sa * y_scale, z))
    return pts


def build_torso_and_heart(root, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    torso = kit.make_pivot("TorsoCore", location=(0.0, 0.0, 0.35), parent=root)

    # 1. Sculpted colossal bronze rib-torso (hollowed appearance via recessed dark breastplate + glowing ribs)
    torso_profile = [
        _octagonal_ring(0.36, 0.28, -1.35),
        _octagonal_ring(0.62, 0.44, -0.85),
        _octagonal_ring(0.92, 0.58, -0.25),
        _octagonal_ring(1.28, 0.74, 0.48),
        _octagonal_ring(1.42, 0.78, 1.05),
        _octagonal_ring(0.96, 0.56, 1.42),
    ]
    kit.loft_sections("TorsoShell", torso_profile, bronze, parent=torso, bevel_width=0.025)

    # 2. Layered Taotie breastplate framing the open chest furnace (facing -Y)
    for side in (-1.0, 1.0):
        tag = "L" if side < 0 else "R"
        kit.add_box_plate(
            f"ChestPectoral_{tag}",
            (0.66, 0.26, 0.72),
            bronze,
            parent=torso,
            location=(side * 0.68, -0.66, 0.72),
            rotation=(0.14, side * -0.18, side * 0.22),
            taper=(0.78, 0.85),
            bevel_width=0.028,
        )
        kit.add_box_plate(
            f"ChestGiltTrim_{tag}",
            (0.58, 0.09, 0.14),
            gilt,
            parent=torso,
            location=(side * 0.66, -0.80, 0.96),
            rotation=(0.12, side * -0.15, side * 0.22),
            taper=(0.85, 0.85),
            bevel_width=0.015,
        )
        # Three curved bronze rib-bars arching over the furnace cavity
        for r_idx in range(3):
            z_off = 0.22 + r_idx * 0.25
            kit.add_box_plate(
                f"FurnaceRib_{tag}_{r_idx}",
                (0.46, 0.11, 0.085),
                gilt if r_idx == 1 else bronze,
                parent=torso,
                location=(side * 0.36, -0.74 + r_idx * 0.02, z_off),
                rotation=(0.06, side * 0.24, side * 0.36),
                taper=(0.72, 0.82),
                bevel_width=0.012,
            )

    # 3. Massive layered Beast-Mask Pauldrons (兽首吞肩铠) & spine dorsal fins
    for side in (-1.0, 1.0):
        tag = "L" if side < 0 else "R"
        for tier in range(3):
            span = 0.82 - tier * 0.14
            kit.add_box_plate(
                f"Pauldron_{tag}_{tier}",
                (span, 0.78 - tier * 0.10, 0.26),
                bronze if tier != 1 else gilt,
                parent=torso,
                location=(side * (1.28 + tier * 0.11), -0.04, 1.08 + tier * 0.19),
                rotation=(0.05, side * (-0.34 - tier * 0.12), side * 0.08),
                taper=(0.72, 0.80),
                bevel_width=0.024,
            )
        # Swept gilt shoulder horn
        horn_loft = [
            [(side * 1.48, -0.22, 1.24), (side * 1.62, -0.06, 1.24), (side * 1.52, 0.12, 1.24)],
            [(side * 1.82, -0.30, 1.48), (side * 1.92, -0.14, 1.48), (side * 1.84, 0.02, 1.48)],
            [(side * 2.08, -0.36, 1.84), (side * 2.13, -0.28, 1.84), (side * 2.09, -0.22, 1.84)],
        ]
        kit.loft_sections(f"PauldronHorn_{tag}", horn_loft, gilt, parent=torso, bevel_width=0.01)

    # Dorsal vertebral spires along +Y back
    for i in range(5):
        z_pos = -0.55 + i * 0.42
        kit.add_box_plate(
            f"DorsalSpine_{i}",
            (0.18, 0.44 + i * 0.05, 0.24),
            gilt if i % 2 == 1 else bronze,
            parent=torso,
            location=(0.0, 0.64 + i * 0.03, z_pos),
            rotation=(-0.38, 0.0, 0.0),
            taper=(0.35, 0.45),
            bevel_width=0.015,
        )

    # 4. Shattered floating lower waist tassets & suspended abyssal stone stalactites
    for i in range(7):
        ang = (2.0 * math.pi * i) / 7.0 + 0.22
        rad = 0.56 + (i % 2) * 0.18
        kit.add_ruin_shard(
            f"LowerRuinShard_{i}",
            radius=0.22 + (i % 3) * 0.05,
            height=0.88 + (i % 2) * 0.34,
            sides=6,
            seed=i + 11,
            mat=stone if i % 2 == 0 else bronze,
            parent=torso,
            location=(rad * math.cos(ang), rad * math.sin(ang), -1.55 - (i % 3) * 0.26),
            rotation=(0.14 * math.sin(i), 0.16 * math.cos(i), ang),
        )
    # Central broken spine tail spike + glowing fissure veins
    kit.add_ruin_shard(
        "CentralAbyssTail",
        radius=0.30,
        height=1.45,
        sides=7,
        seed=99,
        mat=stone,
        parent=torso,
        location=(0.0, 0.04, -1.92),
    )
    for i in range(4):
        ang = (2.0 * math.pi * i) / 4.0 + 0.4
        kit.add_box_plate(
            f"WaistRuneVein_{i}",
            (0.07, 0.07, 0.62),
            rune_glow,
            parent=torso,
            location=(0.48 * math.cos(ang), 0.38 * math.sin(ang), -0.92),
            rotation=(0.0, 0.0, ang),
            bevel_width=0.008,
        )

    # 5. Articulated FurnaceHeart inside hollowed chest (-Y front cavity)
    heart = kit.make_pivot("FurnaceHeart", location=(0.0, -0.44, 0.54), parent=torso)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.34)
    kit.mesh_from_bmesh("FurnaceCoreGem", bm, core_glow, parent=heart, bevel_width=0.012)

    # Intersecting gilt gimbal cages around the furnace core
    for idx, rot in enumerate([(0.4, 0.2, 0.0), (-0.35, 0.5, 1.05)]):
        ring_sections = []
        steps = 16
        for s in range(steps):
            a0 = (2.0 * math.pi * s) / steps
            cx, cz = 0.45 * math.cos(a0), 0.45 * math.sin(a0)
            nx, nz = math.cos(a0), math.sin(a0)
            w = 0.036
            ring_sections.append([
                (cx - nx * w, -w, cz - nz * w),
                (cx + nx * w, -w, cz + nz * w),
                (cx + nx * w, w, cz + nz * w),
                (cx - nx * w, w, cz - nz * w),
            ])
        ring_sections.append(ring_sections[0])
        kit.loft_sections(
            f"FurnaceCage_{idx}",
            ring_sections,
            gilt,
            parent=heart,
            rotation=rot,
            cap_ends=False,
        )

    return torso, heart


def build_head_crown(torso, mats):
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    head = kit.make_pivot("HeadCrown", location=(0.0, -0.14, 1.62), parent=torso)

    # Sculpted armored Nuo-mask skull
    skull_sections = [
        _octagonal_ring(0.28, 0.28, -0.22, front_flatten=0.82),
        _octagonal_ring(0.44, 0.42, 0.06, front_flatten=0.80),
        _octagonal_ring(0.48, 0.46, 0.36, front_flatten=0.78),
        _octagonal_ring(0.38, 0.38, 0.62, front_flatten=0.84),
    ]
    kit.loft_sections("HelmSkull", skull_sections, bronze, parent=head, bevel_width=0.02)

    # Fierce Taotie brow ridge & cheek fangs facing -Y
    for side in (-1.0, 1.0):
        tag = "L" if side < 0 else "R"
        kit.add_box_plate(
            f"BrowRidge_{tag}",
            (0.34, 0.16, 0.11),
            gilt,
            parent=head,
            location=(side * 0.20, -0.37, 0.34),
            rotation=(0.12, side * -0.28, side * 0.24),
            taper=(0.65, 0.8),
            bevel_width=0.012,
        )
        kit.add_box_plate(
            f"CheekGuard_{tag}",
            (0.18, 0.24, 0.36),
            bronze,
            parent=head,
            location=(side * 0.36, -0.26, 0.06),
            rotation=(0.08, side * -0.16, side * 0.15),
            taper=(0.6, 0.8),
            bevel_width=0.014,
        )
        # Twin glowing lateral eyes
        kit.add_box_plate(
            f"EyeGlow_{tag}",
            (0.16, 0.08, 0.065),
            core_glow,
            parent=head,
            location=(side * 0.18, -0.37, 0.24),
            rotation=(0.0, side * -0.22, side * 0.18),
            bevel_width=0.008,
        )

    # Forehead vertical Third Celestial Eye (天眼)
    kit.add_box_plate(
        "ThirdEyeGlow",
        (0.075, 0.09, 0.24),
        rune_glow,
        parent=head,
        location=(0.0, -0.39, 0.44),
        taper=(0.45, 0.7),
        bevel_width=0.008,
    )

    # Swept-back majestic bronze Dragon Horns (双龙巨角)
    for side in (-1.0, 1.0):
        tag = "L" if side < 0 else "R"
        horn_rings = []
        pts_curve = [
            (side * 0.36, -0.08, 0.46, 0.13),
            (side * 0.68, 0.05, 0.68, 0.11),
            (side * 0.96, 0.22, 1.02, 0.075),
            (side * 1.08, 0.32, 1.42, 0.025),
        ]
        for cx, cy, cz, r in pts_curve:
            ring = []
            for k in range(6):
                a = (2.0 * math.pi * k) / 6.0
                ring.append((cx + r * math.cos(a), cy + r * math.sin(a), cz + 0.4 * r * math.sin(a)))
            horn_rings.append(ring)
        kit.loft_sections(f"CrownHorn_{tag}", horn_rings, gilt, parent=head, bevel_width=0.008)

    # Towering shattered Tianmen Imperial Crown (冲天断冕)
    for idx, (x_off, h, tilt) in enumerate([(-0.22, 0.56, 0.16), (0.0, 0.82, 0.0), (0.22, 0.62, -0.16)]):
        kit.add_box_plate(
            f"CrownSpire_{idx}",
            (0.15, 0.10, h),
            gilt if idx == 1 else bronze,
            parent=head,
            location=(x_off, -0.06 + idx * 0.01, 0.74 + h * 0.35),
            rotation=(-0.12, tilt, 0.0),
            taper=(0.42, 0.6),
            bevel_width=0.012,
        )

    return head
