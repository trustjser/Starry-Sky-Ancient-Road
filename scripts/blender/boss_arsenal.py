import math
import boss_kit as kit


def _arc_segment(name, radius, thickness, depth, a_start, a_end, steps, mat, parent, y_pos=0.0):
    """Build a curved bronze armillary ring segment in the vertical X-Z plane."""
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
    return kit.loft_sections(name, sections, mat, parent=parent, cap_ends=True, closed_ring=True, bevel_width=0.014)


def build_halos(root, mats):
    """Build the outer broken celestial armillary ring and inner 8-blade sword wheel."""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    rune_glow = mats["BossRuneGlow"]
    core_glow = mats["BossCoreGlow"]

    # Outer broken celestial armillary ring (behind torso at Y = +0.78)
    halo_outer = kit.make_pivot("HaloOuter", location=(0.0, 0.78, 1.15), parent=root)
    outer_arcs = [
        (-0.32, 0.88, 14),
        (1.08, 2.06, 12),
        (2.26, 3.46, 14),
        (3.72, 4.65, 11),
        (4.92, 5.74, 10),
    ]
    for idx, (a0, a1, steps) in enumerate(outer_arcs):
        _arc_segment(f"OuterRingArc_{idx}", 2.86, 0.24, 0.16, a0, a1, steps, bronze, halo_outer)
        _arc_segment(f"OuterGiltTrim_{idx}", 3.02, 0.06, 0.20, a0 + 0.04, a1 - 0.04, max(4, steps - 2), gilt, halo_outer)
        mid = 0.5 * (a0 + a1)
        # Inset glowing celestial rune tablet on each broken arc
        kit.add_box_plate(
            f"OuterRuneTablet_{idx}",
            (0.14, 0.21, 0.34),
            rune_glow,
            parent=halo_outer,
            location=(2.86 * math.cos(mid), 0.0, 2.86 * math.sin(mid)),
            rotation=(0.0, -mid + math.pi * 0.5, 0.0),
            bevel_width=0.01,
        )

    # Floating broken stone & sundial teeth orbiting outer ring
    for i in range(12):
        a = (2.0 * math.pi * i) / 12.0 + 0.13
        kit.add_box_plate(
            f"OuterSpokeTooth_{i}",
            (0.10, 0.12, 0.42 if i % 2 == 0 else 0.28),
            gilt if i % 3 == 0 else stone,
            parent=halo_outer,
            location=(3.24 * math.cos(a), 0.0, 3.24 * math.sin(a)),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            taper=(0.35, 0.6),
            bevel_width=0.01,
        )

    # Inner counter-rotating 8-blade Bagua sword wheel (Y = +0.52)
    halo_inner = kit.make_pivot("HaloInner", location=(0.0, 0.52, 1.15), parent=root)
    for idx in range(4):
        a0 = idx * (math.pi * 0.5) + 0.09
        a1 = a0 + math.pi * 0.38
        _arc_segment(f"InnerWheelArc_{idx}", 1.96, 0.13, 0.11, a0, a1, 9, gilt, halo_inner)

    for i in range(8):
        a = (2.0 * math.pi * i) / 8.0
        kit.add_box_plate(
            f"InnerSwordSpoke_{i}",
            (0.13, 0.08, 0.64),
            bronze if i % 2 else gilt,
            parent=halo_inner,
            location=(2.18 * math.cos(a), 0.0, 2.18 * math.sin(a)),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            taper=(0.18, 0.45),
            bevel_width=0.008,
        )
        kit.add_box_plate(
            f"InnerNodeGem_{i}",
            (0.09, 0.13, 0.14),
            core_glow if i % 2 == 0 else rune_glow,
            parent=halo_inner,
            location=(1.96 * math.cos(a), 0.0, 1.96 * math.sin(a)),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            bevel_width=0.008,
        )

    return halo_outer, halo_inner


def _build_arm_limb(pivot, tag, scale, bronze, gilt, rune_glow):
    """Build one articulated armored arm limb under the given shoulder pivot."""
    side = -1.0 if "L" in tag else 1.0
    # Upper humerus armor
    kit.add_box_plate(
        f"{tag}_Upper",
        (0.34 * scale, 0.34 * scale, 0.86 * scale),
        bronze,
        parent=pivot,
        location=(side * 0.18 * scale, -0.06 * scale, -0.36 * scale),
        rotation=(0.24, side * -0.22, 0.0),
        taper=(0.80, 0.82),
        bevel_width=0.02 * scale,
    )
    # Ornate elbow guard
    kit.add_box_plate(
        f"{tag}_Elbow",
        (0.40 * scale, 0.40 * scale, 0.24 * scale),
        gilt,
        parent=pivot,
        location=(side * 0.34 * scale, -0.24 * scale, -0.82 * scale),
        rotation=(0.35, side * -0.18, 0.0),
        taper=(0.70, 0.75),
        bevel_width=0.016 * scale,
    )
    # Forearm vambrace reaching forward (-Y)
    kit.add_box_plate(
        f"{tag}_Vambrace",
        (0.32 * scale, 0.88 * scale, 0.32 * scale),
        bronze,
        parent=pivot,
        location=(side * 0.38 * scale, -0.68 * scale, -1.04 * scale),
        rotation=(0.22, 0.0, side * -0.12),
        taper=(0.76, 0.78),
        bevel_width=0.018 * scale,
    )
    kit.add_box_plate(
        f"{tag}_VambraceRune",
        (0.08 * scale, 0.56 * scale, 0.08 * scale),
        rune_glow,
        parent=pivot,
        location=(side * 0.52 * scale, -0.68 * scale, -1.02 * scale),
        rotation=(0.22, 0.0, side * -0.12),
        bevel_width=0.008 * scale,
    )
    # Armored gauntlet fist
    kit.add_box_plate(
        f"{tag}_Gauntlet",
        (0.36 * scale, 0.36 * scale, 0.34 * scale),
        gilt,
        parent=pivot,
        location=(side * 0.32 * scale, -1.18 * scale, -1.14 * scale),
        bevel_width=0.02 * scale,
    )


def build_four_arms_and_weapons(torso, mats):
    """Build four armored arms, ancient halberd, ge polearm, and floating star seal."""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    arm_ul = kit.make_pivot("ArmUpperL", location=(-1.38, -0.05, 1.02), rotation=(0.12, 0.28, -0.16), parent=torso)
    arm_ur = kit.make_pivot("ArmUpperR", location=(1.38, -0.05, 1.02), rotation=(0.12, -0.28, 0.16), parent=torso)
    arm_ll = kit.make_pivot("ArmLowerL", location=(-0.98, -0.18, 0.18), rotation=(-0.18, 0.18, 0.22), parent=torso)
    arm_lr = kit.make_pivot("ArmLowerR", location=(0.98, -0.18, 0.18), rotation=(-0.18, -0.18, -0.22), parent=torso)

    _build_arm_limb(arm_ul, "ArmUpperL", 1.05, bronze, gilt, rune_glow)
    _build_arm_limb(arm_ur, "ArmUpperR", 1.05, bronze, gilt, rune_glow)
    _build_arm_limb(arm_ll, "ArmLowerL", 0.82, bronze, gilt, rune_glow)
    _build_arm_limb(arm_lr, "ArmLowerR", 0.82, bronze, gilt, rune_glow)

    # Upper Right Weapon: 太古方天断戟 (WeaponHalberd)
    halberd = kit.make_pivot("WeaponHalberd", location=(0.34, -1.22, -1.14), rotation=(0.18, -0.14, 0.06), parent=arm_ur)
    kit.add_box_plate("HalberdShaft", (0.11, 0.11, 4.45), bronze, parent=halberd, location=(0.0, 0.0, 0.55), bevel_width=0.012)
    kit.add_box_plate("HalberdCollar", (0.26, 0.24, 0.34), gilt, parent=halberd, location=(0.0, 0.0, 2.02), bevel_width=0.016)
    kit.add_box_plate("HalberdSpearTip", (0.22, 0.08, 0.96), gilt, parent=halberd, location=(0.0, 0.0, 2.66), taper=(0.12, 0.35), bevel_width=0.01)
    # Crescent moon side-blade + molten fracture edge
    kit.add_box_plate(
        "HalberdCrescentBlade",
        (0.68, 0.07, 1.32),
        bronze,
        parent=halberd,
        location=(0.44, 0.0, 2.06),
        rotation=(0.0, 0.12, 0.0),
        taper=(0.55, 0.7),
        bevel_width=0.012,
    )
    kit.add_box_plate(
        "HalberdMoltenEdge",
        (0.12, 0.09, 1.24),
        core_glow,
        parent=halberd,
        location=(0.76, 0.0, 2.06),
        rotation=(0.0, 0.12, 0.0),
        taper=(0.4, 0.6),
        bevel_width=0.008,
    )

    # Upper Left Weapon: 镇渊断戈 (WeaponGe)
    ge = kit.make_pivot("WeaponGe", location=(-0.34, -1.22, -1.14), rotation=(0.22, 0.18, -0.08), parent=arm_ul)
    kit.add_box_plate("GeShaft", (0.11, 0.11, 3.95), bronze, parent=ge, location=(0.0, 0.0, 0.42), bevel_width=0.012)
    kit.add_box_plate("GeCrossBeak", (0.98, 0.08, 0.32), gilt, parent=ge, location=(-0.46, 0.0, 1.92), rotation=(0.0, -0.22, 0.0), taper=(0.25, 0.5), bevel_width=0.01)
    kit.add_box_plate("GeGlowEdge", (0.86, 0.09, 0.09), core_glow, parent=ge, location=(-0.48, 0.0, 1.76), rotation=(0.0, -0.22, 0.0), bevel_width=0.008)

    # Lower Arms Centered Relic: 悬浮镇星巨印 (StarSeal, child of TorsoCore poised before lower palms)
    seal = kit.make_pivot("StarSeal", location=(0.0, -1.42, -0.52), rotation=(0.25, 0.0, 0.785), parent=torso)
    kit.add_box_plate("SealBaseBlock", (0.76, 0.76, 0.46), bronze, parent=seal, bevel_width=0.026)
    kit.add_box_plate("SealGiltRim", (0.84, 0.84, 0.12), gilt, parent=seal, location=(0.0, 0.0, -0.14), bevel_width=0.016)
    kit.add_box_plate("SealDragonKnob", (0.36, 0.36, 0.34), gilt, parent=seal, location=(0.0, 0.0, 0.36), taper=(0.62, 0.62), bevel_width=0.018)
    kit.add_box_plate("SealBottomStamp", (0.62, 0.62, 0.08), rune_glow, parent=seal, location=(0.0, 0.0, -0.24), bevel_width=0.01)
    for k in range(4):
        ang = k * math.pi * 0.5
        kit.add_ruin_shard(
            f"SealOrbitShard_{k}",
            radius=0.09,
            height=0.28,
            sides=5,
            seed=30 + k,
            mat=stone,
            parent=seal,
            location=(0.68 * math.cos(ang), 0.68 * math.sin(ang), 0.0),
        )

    return {
        "ArmUpperL": arm_ul,
        "ArmUpperR": arm_ur,
        "ArmLowerL": arm_ll,
        "ArmLowerR": arm_lr,
        "WeaponHalberd": halberd,
        "WeaponGe": ge,
        "StarSeal": seal,
    }
