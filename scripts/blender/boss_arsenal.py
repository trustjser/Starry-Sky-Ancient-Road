import math
import bmesh
from mathutils import Euler, Matrix, Vector
import boss_kit as kit


def _append_beveled_arc(bm, radius, thickness, depth, a_start, a_end, steps, y_pos=0.0, taper_ends=True, diamond=False):
    """Append a sculpted crescent-tapered bronze armillary arc segment in the X-Z plane."""
    sections = []
    for i in range(steps + 1):
        u = i / steps
        a = a_start + (a_end - a_start) * u
        ca, sa = math.cos(a), math.sin(a)
        end_taper = (0.38 + 0.62 * math.sin(math.pi * u) ** 0.55) if taper_ends else 1.0
        hw = thickness * 0.5 * end_taper
        hd = depth * 0.5 * (0.65 + 0.35 * end_taper)
        r_in, r_out = radius - hw, radius + hw
        r_mid = radius
        if diamond:
            sections.append([
                (r_in * ca, y_pos, r_in * sa),
                (r_mid * ca, y_pos - hd, r_mid * sa),
                (r_out * ca, y_pos, r_out * sa),
                (r_mid * ca, y_pos + hd, r_mid * sa),
            ])
        else:
            sections.append([
                (r_in * ca, y_pos - hd * 0.65, r_in * sa),
                (r_mid * ca, y_pos - hd * 1.15, r_mid * sa),
                (r_out * ca, y_pos - hd * 0.65, r_out * sa),
                (r_out * ca, y_pos + hd * 0.65, r_out * sa),
                (r_mid * ca, y_pos + hd * 1.15, r_mid * sa),
                (r_in * ca, y_pos + hd * 0.65, r_in * sa),
            ])
    kit.append_loft(bm, sections, cap_ends=True, closed_ring=True)


def build_halos(root, mats):
    """Build grand fractured ancient bronze armillary halo & 8-blade Bagua flying-sword wheel."""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    rune_glow = mats["BossRuneGlow"]
    core_glow = mats["BossCoreGlow"]

    # 1. Outer fractured bronze armillary ring (refined crescent profiles, hairline rune inlays — zero chunky tape blocks!)
    halo_outer = kit.make_pivot("HaloOuter", location=(0.0, 0.84, 1.24), parent=root)
    bm_out_bronze = bmesh.new()
    bm_out_gilt = bmesh.new()
    bm_out_stone = bmesh.new()
    bm_out_rune = bmesh.new()

    outer_arcs = [
        (-0.28, 0.86, 10),
        (1.06, 2.08, 9),
        (2.28, 3.44, 10),
        (3.70, 4.66, 8),
        (4.90, 5.76, 8),
    ]
    for a0, a1, steps in outer_arcs:
        _append_beveled_arc(bm_out_bronze, 3.04, 0.19, 0.13, a0, a1, steps, taper_ends=True)
        _append_beveled_arc(bm_out_gilt, 3.16, 0.052, 0.17, a0 + 0.05, a1 - 0.05, max(5, steps - 2), taper_ends=True, diamond=True)
        _append_beveled_arc(bm_out_gilt, 2.91, 0.036, 0.15, a0 + 0.08, a1 - 0.08, max(5, steps - 3), taper_ends=True, diamond=True)
        # Delicate recessed hairline glowing rune-slit inlaid along the arc midline (NOT thick cyan blocks!)
        _append_beveled_arc(bm_out_rune, 3.04, 0.028, 0.16, a0 + 0.22, a1 - 0.22, 5, taper_ends=True, diamond=True)
        # Sculpted bronze finial bracket at arc midpoint
        mid = 0.5 * (a0 + a1)
        kit.append_box(
            bm_out_gilt,
            (0.08, 0.18, 0.26),
            location=(3.04 * math.cos(mid), 0.0, 3.04 * math.sin(mid)),
            rotation=(0.0, -mid + math.pi * 0.5, 0.0),
            taper=(0.55, 0.72),
        )

    # Bridge the five broken arcs with pierced bronze suns. The radial prongs
    # and jewel sit inside the original outer envelope so they can spin freely.
    for i, (_, end, _) in enumerate(outer_arcs):
        next_arc = outer_arcs[(i + 1) % len(outer_arcs)][0]
        a = .5 * (end + next_arc + (math.tau if i == 4 else 0))
        frame = Matrix.Translation((3.04 * math.cos(a), 0, 3.04 * math.sin(a))) @ Euler(
            (0, math.pi * .5 - a, 0), 'XYZ'
        ).to_matrix().to_4x4()
        kit.append_tube_curve(bm_out_gilt, [
            (-.42,0,.02),(-.214,-.05,.114),(0,-.072,.269),(.214,-.05,.114),
            (.42,0,.02),(.214,-.05,-.108),(0,-.072,-.17),(-.214,-.05,-.108)
        ], [.031,.049,.044,.049,.031,.033,.031,.033], sides=5, xform=frame, closed_loop=True)
        kit.append_tube_curve(bm_out_stone, [(0,0,-.194), (0,0,.062),
                              (0,0,.239), (0,0,.625)], [.01,.164,.082,.006], sides=6, xform=frame)
        kit.append_tube_curve(bm_out_rune, [(0,-.12,-.052), (0,-.157,.066),
                              (0,-.115,.194)], [.01,.062,.008], sides=4, xform=frame)
    for a0, a1, _ in outer_arcs:
        for k in range(-2, 3):
            a = .5 * (a0 + a1) + k * .105
            kit.append_box(bm_out_gilt, (.068, .115, .255 if k else .366),
                           location=(3.21 * math.cos(a), 0, 3.21 * math.sin(a)),
                           rotation=(0, math.pi * .5 - a, 0), taper=(.10,.24))

    kit.finish_bmesh("OuterRingBronze", bm_out_bronze, bronze, parent=halo_outer, bevel_width=0.0)
    kit.finish_bmesh("OuterRingGilt", bm_out_gilt, gilt, parent=halo_outer, bevel_width=0.0)
    kit.finish_bmesh("OuterSpokesStone", bm_out_stone, stone, parent=halo_outer, bevel_width=0.0)
    kit.finish_bmesh("OuterRuneTablets", bm_out_rune, rune_glow, parent=halo_outer, bevel_width=0.0)

    # 2. Inner counter-rotating 8-sword Bagua Flying-Sword Wheel (青铜飞剑星轮)
    halo_inner = kit.make_pivot("HaloInner", location=(0.0, 0.56, 1.24), parent=root)
    bm_in_bronze = bmesh.new()
    bm_in_gilt = bmesh.new()
    bm_in_core = bmesh.new()
    bm_in_rune = bmesh.new()

    for idx in range(4):
        a0 = idx * (math.pi * 0.5) + 0.08
        a1 = a0 + math.pi * 0.39
        _append_beveled_arc(bm_in_gilt, 2.08, 0.085, 0.09, a0, a1, 7, taper_ends=True, diamond=True)

    # 8 razor-lean double-edged ancient bronze ceremonial flying swords
    for i in range(8):
        a = (2.0 * math.pi * i) / 8.0
        ca, sa = math.cos(a), math.sin(a)
        xform = Matrix.Translation(Vector((2.10 * ca, 0.0, 2.10 * sa))) @ Euler(
            (0.0, -a + math.pi * 0.5, 0.0), "XYZ"
        ).to_matrix().to_4x4()
        target_bm = bm_in_bronze if i % 2 else bm_in_gilt
        sword_sections = [
            [(-0.056, 0.0, -0.02), (0.0, -0.036, -0.02), (0.056, 0.0, -0.02), (0.0, 0.036, -0.02)],
            [(-0.072, 0.0, 0.22), (0.0, -0.042, 0.22), (0.072, 0.0, 0.22), (0.0, 0.042, 0.22)],
            [(-0.044, 0.0, 0.54), (0.0, -0.026, 0.54), (0.044, 0.0, 0.54), (0.0, 0.026, 0.54)],
            [(-0.006, 0.0, 0.84), (0.0, -0.006, 0.84), (0.006, 0.0, 0.84), (0.0, 0.006, 0.84)],
        ]
        kit.append_loft(target_bm, sword_sections, cap_ends=True, closed_ring=True, xform=xform)
        # Winged bronze sword crossguard
        kit.append_box(
            bm_in_gilt,
            (0.22, 0.09, 0.05),
            location=(2.09 * ca, 0.0, 2.09 * sa),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            taper=(0.72, 0.8),
        )
        gem_bm = bm_in_core if i % 2 == 0 else bm_in_rune
        kit.append_box(
            gem_bm,
            (0.055, 0.095, 0.11),
            location=(2.04 * ca, 0.0, 2.04 * sa),
            rotation=(0.0, -a + math.pi * 0.5, 0.0),
            taper=(0.45, 0.55),
        )

    kit.finish_bmesh("InnerSwordsBronze", bm_in_bronze, bronze, parent=halo_inner, bevel_width=0.0)
    kit.finish_bmesh("InnerWheelAndSwordsGilt", bm_in_gilt, gilt, parent=halo_inner, bevel_width=0.0)
    kit.finish_bmesh("InnerNodeGemsCore", bm_in_core, core_glow, parent=halo_inner, bevel_width=0.0)
    kit.finish_bmesh("InnerNodeGemsRune", bm_in_rune, rune_glow, parent=halo_inner, bevel_width=0.0)

    return halo_outer, halo_inner


def _build_articulated_arm(
    shoulder_pivot,
    forearm_name,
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
    """Build a true 2-segment articulated arm (Shoulder -> Upper Arm, Child Elbow Pivot -> Forearm + Clawed Gauntlet)."""
    s = scale
    p_sh = Vector((0.0, 0.0, 0.0))
    v_upper = (p_el - p_sh).normalized()
    v_fore = (p_wr - p_el).normalized()
    v_hand = (p_palm - p_wr).normalized()

    out_hint = Vector((side, -0.14, 0.0)).normalized()
    u_out = (out_hint - v_upper * out_hint.dot(v_upper)).normalized()
    u_back = v_upper.cross(u_out).normalized()
    if u_back.y < 0.0:
        u_back = -u_back

    f_out = (out_hint - v_fore * out_hint.dot(v_fore)).normalized()
    f_up = f_out.cross(v_fore).normalized()
    if f_up.z < 0.0:
        f_up = -f_up

    # =====================================================================
    # SEGMENT 1: UPPER ARM (attached to Shoulder Pivot)
    # =====================================================================
    bm_u_bronze = bmesh.new()
    bm_u_gilt = bmesh.new()

    # Fluted angular deltoid shoulder guard + stepped overlapping upper-arm lappets (kills chrome sausage look!)
    sh_pts = [
        p_sh - v_upper * (0.14 * s),
        p_sh - v_upper * (0.03 * s),
        p_sh + v_upper * (0.10 * s),
        p_sh + v_upper * (0.24 * s),
    ]
    sh_rads = [(0.17 * s, 0.17 * s), (0.29 * s, 0.26 * s), (0.30 * s, 0.27 * s), (0.24 * s, 0.22 * s)]
    kit.append_tube_curve(bm_u_bronze, sh_pts, sh_rads, sides=8, flute_amp=0.10, flute_freq=4)
    kit.append_tube_curve(
        bm_u_gilt,
        [p_sh + v_upper * (0.16 * s), p_sh + v_upper * (0.24 * s)],
        [(0.28 * s, 0.25 * s), (0.245 * s, 0.225 * s)],
        sides=8,
        flute_amp=0.10,
        flute_freq=4,
    )

    # Fluted octagonal ancient bronze humerus / bicep armor sleeve (bolder warrior-titan volume!)
    hum_pts = [
        p_sh + v_upper * (0.14 * s),
        p_sh.lerp(p_el, 0.36),
        p_sh.lerp(p_el, 0.68),
        p_el - v_upper * (0.04 * s),
        p_el + v_upper * (0.06 * s),
    ]
    hum_rads = [
        (0.245 * s, 0.228 * s),
        (0.265 * s, 0.235 * s),
        (0.225 * s, 0.205 * s),
        (0.195 * s, 0.185 * s),
        (0.165 * s, 0.160 * s),
    ]
    kit.append_tube_curve(bm_u_bronze, hum_pts, hum_rads, sides=8, flute_amp=0.14, flute_freq=4)

    # Hinged bands around the biceps with a relief spine along the viewing edge.
    for f, r in [(.30, .275), (.66, .237), (.78, .218)]:
        center = p_sh.lerp(p_el, f)
        kit.append_tube_curve(bm_u_gilt, [center-v_upper*.025*s, center, center+v_upper*.024*s],
                              [r*s, (r+.012)*s, (r-.01)*s], sides=8)
    ridge = [p_sh.lerp(p_el, f) - u_back * (r * s)
             for f, r in [(.24, .245), (.43, .266), (.72, .223), (.94, .17)]]
    kit.append_blade_arc(bm_u_bronze, [p-u_out*.11*s for p in ridge],
                         [p+u_out*.11*s for p in ridge], [.026*s,.068*s,.041*s,.009*s])
    kit.append_tube_curve(bm_u_gilt, [p-u_back*d*s for p,d in zip(ridge,[.03,.063,.042,.008])],
                          [.014*s,.026*s,.013*s,.003*s], sides=4)

    # Chiseled outer bronze bicep shield blade + gilded spine ridge
    b_in = [
        p_sh.lerp(p_el, 0.18) + u_out * (0.16 * s),
        p_sh.lerp(p_el, 0.50) + u_out * (0.19 * s),
        p_sh.lerp(p_el, 0.84) + u_out * (0.15 * s),
    ]
    b_out = [
        p_sh.lerp(p_el, 0.22) + u_out * (0.31 * s) + u_back * (0.05 * s),
        p_sh.lerp(p_el, 0.52) + u_out * (0.35 * s) + u_back * (0.06 * s),
        p_sh.lerp(p_el, 0.82) + u_out * (0.26 * s) + u_back * (0.04 * s),
    ]
    kit.append_blade_arc(bm_u_bronze, b_in, b_out, [0.068 * s, 0.082 * s, 0.050 * s])
    kit.append_tube_curve(bm_u_gilt, b_out, [0.024 * s, 0.032 * s, 0.020 * s], sides=5)

    # Spherical bronze elbow hinge core (hides gap cleanly during deep elbow bends!)
    el_ball_pts = [
        p_el - v_upper * (0.11 * s),
        p_el,
        p_el + v_upper * (0.10 * s),
    ]
    kit.append_tube_curve(bm_u_bronze, el_ball_pts, [0.13 * s, 0.185 * s, 0.13 * s], sides=8)

    kit.finish_bmesh(f"{tag}_UpperBronze", bm_u_bronze, bronze, parent=shoulder_pivot, bevel_width=0.0)
    kit.finish_bmesh(f"{tag}_UpperGilt", bm_u_gilt, gilt, parent=shoulder_pivot, bevel_width=0.0)

    # =====================================================================
    # SEGMENT 2: CHILD FOREARM PIVOT AT ELBOW (articulates independently!)
    # =====================================================================
    forearm_pivot = kit.make_pivot(forearm_name, location=p_el, rotation=(0.0, 0.0, 0.0), parent=shoulder_pivot)

    # Transform landmarks into Forearm Pivot local coordinates (origin = elbow p_el!)
    q_el = Vector((0.0, 0.0, 0.0))
    q_wr = p_wr - p_el
    q_palm = p_palm - p_el

    bm_f_bronze = bmesh.new()
    bm_f_gilt = bmesh.new()
    bm_f_rune = bmesh.new()

    # Flared elbow guard collar + soaring double-winged curved elbow blades (护肘双飞刃)
    el_guard_pts = [
        q_el - v_fore * (0.08 * s) + f_out * (0.08 * s),
        q_el + f_out * (0.16 * s) + u_back * (0.08 * s),
        q_el + v_fore * (0.12 * s) + f_out * (0.08 * s),
    ]
    kit.append_tube_curve(bm_f_gilt, el_guard_pts, [0.068 * s, 0.095 * s, 0.064 * s], sides=6)

    fin_dir = (u_back * 0.68 + f_out * 0.60 - v_fore * 0.42).normalized()
    fin_in = [
        q_el - v_fore * (0.06 * s) + f_out * (0.10 * s),
        q_el + f_out * (0.15 * s) + u_back * (0.06 * s),
        q_el + v_fore * (0.16 * s) + f_out * (0.10 * s),
    ]
    fin_out = [
        q_el - v_fore * (0.14 * s) + fin_dir * (0.42 * s),
        q_el + fin_dir * (0.64 * s) + f_out * (0.14 * s),
        q_el + v_fore * (0.10 * s) + fin_dir * (0.32 * s),
    ]
    kit.append_blade_arc(bm_f_bronze, fin_in, fin_out, [0.036 * s, 0.052 * s, 0.024 * s])
    kit.append_tube_curve(bm_f_gilt, fin_out, [0.018 * s, 0.026 * s, 0.012 * s], sides=5)

    # Fluted angular forearm vambrace + dramatic flared lotus-petal bronze wrist cuff
    fore_pts = [
        q_el - v_fore * (0.05 * s),
        q_el.lerp(q_wr, 0.24),
        q_el.lerp(q_wr, 0.60),
        q_el.lerp(q_wr, 0.85),
        q_wr,
        q_wr + v_fore * (0.07 * s),
    ]
    fore_rads = [
        (0.160 * s, 0.160 * s),
        (0.220 * s, 0.195 * s),
        (0.195 * s, 0.175 * s),
        (0.158 * s, 0.148 * s),
        (0.232 * s, 0.208 * s),
        (0.192 * s, 0.175 * s),
    ]
    kit.append_tube_curve(bm_f_bronze, fore_pts, fore_rads, sides=8, flute_amp=0.14, flute_freq=4)

    for f, r in [(.24, .235), (.38, .217)]:
        center = q_el.lerp(q_wr, f)
        kit.append_tube_curve(bm_f_gilt, [center-v_fore*.022*s, center+v_fore*.022*s],
                              [r*s, (r-.012)*s], sides=8)

    # Scalloped gilded wrist cuff rim
    kit.append_tube_curve(
        bm_f_gilt,
        [q_el.lerp(q_wr, 0.88), q_wr, q_wr + v_fore * (0.06 * s)],
        [(0.178 * s, 0.165 * s), (0.248 * s, 0.224 * s), (0.212 * s, 0.195 * s)],
        sides=8,
        flute_amp=0.12,
        flute_freq=4,
    )

    # Chiseled outer forearm fin-shield + recessed hairline rune inlay
    v_in = [
        q_el.lerp(q_wr, 0.14) + f_out * (0.16 * s),
        q_el.lerp(q_wr, 0.52) + f_out * (0.18 * s),
        q_el.lerp(q_wr, 0.88) + f_out * (0.16 * s),
    ]
    v_out = [
        q_el.lerp(q_wr, 0.16) + f_out * (0.28 * s) + f_up * (0.05 * s),
        q_el.lerp(q_wr, 0.52) + f_out * (0.32 * s) + f_up * (0.06 * s),
        q_el.lerp(q_wr, 0.90) + f_out * (0.26 * s) + f_up * (0.04 * s),
    ]
    kit.append_blade_arc(bm_f_bronze, v_in, v_out, [0.048 * s, 0.060 * s, 0.042 * s])
    kit.append_tube_curve(bm_f_gilt, v_out, [0.022 * s, 0.030 * s, 0.022 * s], sides=5)

    vamb_rune_pts = [
        q_el.lerp(q_wr, 0.24) + f_out * (0.215 * s) - f_up * (0.032 * s),
        q_el.lerp(q_wr, 0.78) + f_out * (0.205 * s) - f_up * (0.032 * s),
    ]
    kit.append_tube_curve(bm_f_rune, vamb_rune_pts, [0.014 * s, 0.013 * s], sides=5)

    # Articulated Clawed Bronze Gauntlet
    if not is_lower and weapon_rot is not None:
        w_mat = Euler(weapon_rot, "XYZ").to_matrix()
        w_shaft = (w_mat @ Vector((0.0, 0.0, 1.0))).normalized()
        back_dir = q_wr - q_palm
        back_dir = (back_dir - w_shaft * back_dir.dot(w_shaft)).normalized()
        front_dir = -back_dir
        palm_side = w_shaft.cross(back_dir).normalized()
        if palm_side.x * side < 0.0:
            palm_side = -palm_side

        palm_center = q_palm + back_dir * (0.105 * s)
        hand_pts = [
            q_wr,
            q_wr.lerp(palm_center, 0.55),
            palm_center,
            palm_center + palm_side * (0.04 * s) + front_dir * (0.03 * s),
        ]
        hand_rads = [(0.135 * s, 0.115 * s), (0.145 * s, 0.115 * s), (0.140 * s, 0.095 * s), (0.110 * s, 0.075 * s)]
        kit.append_tube_curve(bm_f_bronze, hand_pts, hand_rads, sides=6)

        knuckle_base = q_palm + back_dir * (0.07 * s) + palm_side * (0.095 * s)
        kit.append_tube_curve(
            bm_f_gilt,
            [knuckle_base - w_shaft * (0.135 * s), knuckle_base, knuckle_base + w_shaft * (0.135 * s)],
            [0.034 * s, 0.046 * s, 0.034 * s],
            sides=6,
        )

        grip_r = 0.088 * s
        for f_idx, z_frac in enumerate([-0.108, -0.036, 0.036, 0.108]):
            f_scale = 1.0 if f_idx in (1, 2) else 0.90
            c_shaft = q_palm + w_shaft * (z_frac * s)
            f_pts = [
                c_shaft + back_dir * (grip_r * 0.95) + palm_side * (grip_r * 0.92),
                c_shaft + palm_side * (grip_r * 1.18) + front_dir * (grip_r * 0.28),
                c_shaft + palm_side * (grip_r * 0.55) + front_dir * (grip_r * 1.15),
                c_shaft - palm_side * (grip_r * 0.42) + front_dir * (grip_r * 1.02),
                c_shaft - palm_side * (grip_r * 0.88) + front_dir * (grip_r * 0.36),
            ]
            kit.append_tube_curve(bm_f_bronze, f_pts[:3], [0.033 * s * f_scale, 0.029 * s * f_scale, 0.025 * s * f_scale], sides=5)
            kit.append_tube_curve(bm_f_gilt, f_pts[2:], [0.025 * s * f_scale, 0.019 * s * f_scale, 0.008 * s * f_scale], sides=5)

        th_c = q_palm + w_shaft * (0.125 * s)
        thumb_pts = [
            q_palm + back_dir * (0.11 * s) - palm_side * (0.05 * s) + w_shaft * (0.04 * s),
            th_c + back_dir * (0.04 * s) - palm_side * (grip_r * 1.15),
            th_c + front_dir * (grip_r * 0.65) - palm_side * (grip_r * 0.92),
            th_c + front_dir * (grip_r * 1.12) - palm_side * (grip_r * 0.15) - w_shaft * (0.02 * s),
        ]
        kit.append_tube_curve(bm_f_bronze, thumb_pts[:3], [0.036 * s, 0.032 * s, 0.026 * s], sides=5)
        kit.append_tube_curve(bm_f_gilt, thumb_pts[2:], [0.026 * s, 0.010 * s], sides=5)
    else:
        fwd_h = v_hand
        in_dir = Vector((-side, -0.22, 0.08)).normalized()
        in_dir = (in_dir - fwd_h * in_dir.dot(fwd_h)).normalized()
        up_h = in_dir.cross(fwd_h).normalized()
        if up_h.z < 0.0:
            up_h = -up_h

        kit.append_tube_curve(
            bm_f_bronze,
            [q_wr, q_wr.lerp(q_palm, 0.55), q_palm],
            [(0.132 * s, 0.090 * s), (0.150 * s, 0.088 * s), (0.142 * s, 0.075 * s)],
            sides=6,
        )
        kit.append_tube_curve(
            bm_f_gilt,
            [
                q_palm - in_dir * (0.072 * s) - up_h * (0.125 * s),
                q_palm - in_dir * (0.092 * s),
                q_palm - in_dir * (0.072 * s) + up_h * (0.125 * s),
            ],
            [0.030 * s, 0.042 * s, 0.030 * s],
            sides=6,
        )

        for u_off, l_sc, curl, spread in [
            (0.105, 1.08, 0.85, 0.26),
            (0.035, 1.20, 1.05, 0.08),
            (-0.035, 1.14, 1.10, -0.08),
            (-0.105, 0.96, 0.90, -0.26),
        ]:
            base = q_palm + up_h * (u_off * s)
            f_dir = (fwd_h + up_h * spread).normalized()
            f_pts = [
                base,
                base + f_dir * (0.11 * s * l_sc) + in_dir * (0.03 * s * curl),
                base + f_dir * (0.22 * s * l_sc) + in_dir * (0.11 * s * curl),
                base + f_dir * (0.29 * s * l_sc) + in_dir * (0.23 * s * curl),
            ]
            kit.append_tube_curve(bm_f_bronze, f_pts[:3], [0.038 * s, 0.032 * s, 0.024 * s], sides=5)
            kit.append_tube_curve(bm_f_gilt, f_pts[2:], [0.024 * s, 0.010 * s], sides=5)

        t_base = q_wr.lerp(q_palm, 0.65) + up_h * (0.10 * s) + in_dir * (0.04 * s)
        t_pts = [
            t_base,
            t_base + (fwd_h * 0.55 + up_h * 0.72 + in_dir * 0.42).normalized() * (0.12 * s),
            t_base + (fwd_h * 0.58 + up_h * 0.60 + in_dir * 0.68).normalized() * (0.24 * s),
            t_base + (fwd_h * 0.52 + up_h * 0.36 + in_dir * 0.90).normalized() * (0.32 * s),
        ]
        kit.append_tube_curve(bm_f_bronze, t_pts[:3], [0.040 * s, 0.033 * s, 0.025 * s], sides=5)
        kit.append_tube_curve(bm_f_gilt, t_pts[2:], [0.025 * s, 0.010 * s], sides=5)

    kit.finish_bmesh(f"{tag}_ArmorBronze", bm_f_bronze, bronze, parent=forearm_pivot, bevel_width=0.0)
    kit.finish_bmesh(f"{tag}_ArmorGilt", bm_f_gilt, gilt, parent=forearm_pivot, bevel_width=0.0)
    kit.finish_bmesh(f"{tag}_RuneInlay", bm_f_rune, rune_glow, parent=forearm_pivot, bevel_width=0.0)

    return forearm_pivot, q_palm


def _pole_clasps(bronze, gilt, rune):
    # Gilded knops and a lantern-shaped socket beneath each weapon head.
    for z, span in [(-1.36,.33), (.49,.19), (1.54,.36)]:
        kit.append_tube_curve(bronze, [(0,0,z-span), (0,0,z-.066), (0,0,z), (0,0,z+.05), (0,0,z+span)],
                              [.044,.094,.115,.091,.043], sides=8, flute_amp=.13)
        kit.append_tube_curve(gilt, [(0,0,z-.04), (0,0,z), (0,0,z+.03)],
                              [.111,.123,.116], sides=8)
    kit.append_tube_curve(rune, [(0,0,1.432),(0,0,1.46)], [.092,.10], sides=8)


def _build_halberd(forearm_ur, q_palm_r, weapon_rot_r, bronze, gilt, core_glow, rune_glow):
    """Build grand 太古方天断戟 attached to ForearmUpperR palm with razor crescent blade & dragon-wing guard."""
    halberd = kit.make_pivot("WeaponHalberd", location=q_palm_r, rotation=weapon_rot_r, parent=forearm_ur)

    bm_bronze = bmesh.new()
    bm_gilt = bmesh.new()
    bm_core = bmesh.new()
    bm_rune = bmesh.new()

    _pole_clasps(bm_bronze, bm_gilt, bm_rune)

    # Leaner, grander fluted octagonal bronze polearm shaft
    shaft_pts = [(0.0, 0.0, z) for z in (-1.74, -0.82, 0.0, 1.12, 2.08, 2.52)]
    shaft_rads = [0.046, 0.050, 0.054, 0.052, 0.058, 0.052]
    kit.append_tube_curve(bm_bronze, shaft_pts, shaft_rads, sides=8, flute_amp=0.08, flute_freq=4)

    for z_ring, r_ring, h_ring in [
        (-1.68, 0.076, 0.14),
        (-0.26, 0.074, 0.08),
        (0.26, 0.074, 0.08),
        (1.16, 0.074, 0.10),
        (1.76, 0.082, 0.10),
        (2.40, 0.088, 0.12),
    ]:
        kit.append_tube_curve(
            bm_gilt,
            [(0.0, 0.0, z_ring - h_ring * 0.5), (0.0, 0.0, z_ring), (0.0, 0.0, z_ring + h_ring * 0.5)],
            [r_ring * 0.85, r_ring, r_ring * 0.85],
            sides=8,
        )

    # Fluted bronze pommel spike (戟镦)
    pommel_sections = [
        [(-0.070, 0.0, -1.74), (0.0, -0.070, -1.74), (0.070, 0.0, -1.74), (0.0, 0.070, -1.74)],
        [(-0.084, 0.0, -1.86), (0.0, -0.084, -1.86), (0.084, 0.0, -1.86), (0.0, 0.084, -1.86)],
        [(-0.008, 0.0, -2.32), (0.0, -0.008, -2.32), (0.008, 0.0, -2.32), (0.0, 0.008, -2.32)],
    ]
    kit.append_loft(bm_bronze, pommel_sections, cap_ends=True, closed_ring=True)

    # Dragon-mouth collar + sweeping curved dragon-ear guard fins (吞口龙耳)
    kit.append_box(bm_bronze, (0.18, 0.16, 0.58), location=(0.0, 0.0, 2.12), taper=(0.86, 0.86))
    for wing_side in (-1.0, 1.0):
        w_in = [(wing_side * 0.05, 0.0, 2.20), (wing_side * 0.07, 0.0, 2.38), (wing_side * 0.05, 0.0, 2.54)]
        w_out = [(wing_side * 0.22, 0.0, 2.04), (wing_side * 0.32, 0.0, 2.30), (wing_side * 0.14, 0.0, 2.66)]
        kit.append_blade_arc(bm_gilt, w_in, w_out, [0.022, 0.032, 0.014])

    # Arched gilt bridges holding the open crescent moon window
    kit.append_tube_curve(bm_gilt, [(0.06, 0.0, 2.30), (0.26, 0.0, 2.38), (0.44, 0.0, 2.34)], [(0.040, 0.032), (0.034, 0.028), (0.038, 0.030)], sides=6)
    kit.append_tube_curve(bm_gilt, [(0.06, 0.0, 1.88), (0.26, 0.0, 1.80), (0.44, 0.0, 1.84)], [(0.040, 0.032), (0.034, 0.028), (0.038, 0.030)], sides=6)

    # Sleek diamond-section spear blade tip (戟锋)
    spear_specs = [
        (2.46, 0.135, 0.048),
        (2.64, 0.095, 0.044),
        (2.94, 0.128, 0.046),
        (3.32, 0.068, 0.028),
        (3.68, 0.006, 0.006),
    ]
    spear_sections = [[(-wx, 0.0, z), (0.0, -ty, z), (wx, 0.0, z), (0.0, ty, z)] for z, wx, ty in spear_specs]
    kit.append_loft(bm_gilt, spear_sections, cap_ends=True, closed_ring=True)
    kit.append_tube_curve(bm_bronze, [(0.0, 0.0, 2.50), (0.0, 0.0, 3.36)], [(0.032, 0.050), (0.010, 0.018)], sides=6)
    kit.append_box(bm_core, (0.040, 0.062, 0.22), location=(0.0, 0.0, 2.74), taper=(0.30, 0.55))

    # Sweeping curved Crescent Moon Halberd Blade (方天月牙戟刃) + razor-crisp molten edge
    n_arc = 12
    z_center = 2.10
    half_h = 1.10
    crescent_in, crescent_out, crescent_t = [], [], []
    molten_in, molten_out, molten_t = [], [], []
    spine_gilt_pts, spine_gilt_rads = [], []

    for i in range(n_arc + 1):
        t = -1.0 + 2.0 * (i / n_arc)
        z = z_center + half_h * t + 0.04 * t
        x_in = 0.48 - 0.28 * (t * t) + 0.02 * t
        belly = max(0.0, math.cos(0.5 * math.pi * t)) ** 0.78
        chord_w = 0.78 * belly
        x_out = x_in + chord_w + 0.012

        crescent_in.append((x_in, 0.0, z))
        crescent_out.append((x_out, 0.0, z))
        crescent_t.append(0.010 + 0.040 * belly)

        # Razor-sharp slim molten-gold edge (never blooms into a fuzzy blob!)
        mx_in = x_in + chord_w * 0.90
        mx_out = x_out + 0.024 * (0.25 + 0.75 * belly)
        molten_in.append((mx_in, 0.0, z))
        molten_out.append((mx_out, 0.0, z))
        molten_t.append(0.007 + 0.015 * belly)

        if abs(t) <= 0.86:
            spine_gilt_pts.append((x_in - 0.010, 0.0, z))
            spine_gilt_rads.append((0.020 + 0.010 * belly, 0.026 + 0.012 * belly))

    kit.append_blade_arc(bm_bronze, crescent_in, crescent_out, crescent_t, mid_bias=0.34)
    kit.append_blade_arc(bm_core, molten_in, molten_out, molten_t, mid_bias=0.45)
    kit.append_tube_curve(bm_gilt, spine_gilt_pts, spine_gilt_rads, sides=6)

    # A cloud-and-thunder meander on both sides of the blade.
    for face in (-1, 1):
        def stroke(bm, points, widths):
            kit.append_tube_curve(bm, [(x, face*y, z) for x,y,z in points], widths, sides=5)
        for tip in (-1, 1):
            stroke(bm_gilt, [
                (.48,.035,2.1), (.60,.048,2.1+tip*.19),
                (.765,.053,2.1+tip*.235), (.795,.045,2.1+tip*.415),
                (.623,.048,2.1+tip*.493), (.49,.038,2.1+tip*.389),
                (.48,.031,2.1+tip*.68), (.31,.016,2.1+tip*.956)
            ], [.024,.021,.023,.02,.019,.017,.02,.005])
            stroke(bm_rune, [(.595,.048,2.1+tip*.288), (.653,.055,2.1+tip*.36),
                             (.61,.048,2.1+tip*.418)], [.007,.027,.007])
        stroke(bm_gilt, [(.712,.046,1.974),(.914,.043,2.10),(.712,.046,2.226),
                         (.562,.044,2.1),(.712,.046,1.974)], [.022]*5)
        stroke(bm_rune, [(.60,.048,2.1),(.712,.055,2.1),(.872,.042,2.1)], [.008,.064,.007])

    kit.finish_bmesh("HalberdBodyBronze", bm_bronze, bronze, parent=halberd, bevel_width=0.0)
    kit.finish_bmesh("HalberdFittingsGilt", bm_gilt, gilt, parent=halberd, bevel_width=0.0)
    kit.finish_bmesh("HalberdMoltenEdge", bm_core, core_glow, parent=halberd, bevel_width=0.0)
    kit.finish_bmesh("HalberdRuneInlay", bm_rune, rune_glow, parent=halberd, bevel_width=0.0)
    return halberd


def _build_ge(forearm_ul, q_palm_l, weapon_rot_l, bronze, gilt, core_glow, rune_glow):
    """Build grand 镇渊青铜古戈 attached to ForearmUpperL palm with curved beak 援, swept 胡 throat & 内 butt."""
    ge = kit.make_pivot("WeaponGe", location=q_palm_l, rotation=weapon_rot_l, parent=forearm_ul)

    bm_bronze = bmesh.new()
    bm_gilt = bmesh.new()
    bm_core = bmesh.new()
    bm_rune = bmesh.new()

    _pole_clasps(bm_bronze, bm_gilt, bm_rune)
    shaft_pts = [(0.0, 0.0, z) for z in (-1.66, -0.78, 0.0, 1.06, 2.00, 2.48)]
    shaft_rads = [0.046, 0.050, 0.054, 0.052, 0.058, 0.050]
    kit.append_tube_curve(bm_bronze, shaft_pts, shaft_rads, sides=8, flute_amp=0.08, flute_freq=4)

    for z_ring, r_ring, h_ring in [
        (-1.60, 0.074, 0.14),
        (-0.26, 0.074, 0.08),
        (0.26, 0.074, 0.08),
        (1.10, 0.072, 0.10),
        (1.72, 0.080, 0.10),
        (2.38, 0.082, 0.12),
    ]:
        kit.append_tube_curve(
            bm_gilt,
            [(0.0, 0.0, z_ring - h_ring * 0.5), (0.0, 0.0, z_ring), (0.0, 0.0, z_ring + h_ring * 0.5)],
            [r_ring * 0.85, r_ring, r_ring * 0.85],
            sides=8,
        )

    pom_sections = [
        [(-0.068, 0.0, -1.66), (0.0, -0.068, -1.66), (0.068, 0.0, -1.66), (0.0, 0.068, -1.66)],
        [(-0.080, 0.0, -1.78), (0.0, -0.080, -1.78), (0.080, 0.0, -1.78), (0.0, 0.080, -1.78)],
        [(-0.008, 0.0, -2.20), (0.0, -0.008, -2.20), (0.008, 0.0, -2.20), (0.0, 0.008, -2.20)],
    ]
    kit.append_loft(bm_bronze, pom_sections, cap_ends=True, closed_ring=True)

    finial_sections = [
        [(-0.090, 0.0, 2.42), (0.0, -0.056, 2.42), (0.090, 0.0, 2.42), (0.0, 0.056, 2.42)],
        [(-0.074, 0.0, 2.68), (0.0, -0.042, 2.68), (0.074, 0.0, 2.68), (0.0, 0.042, 2.68)],
        [(-0.006, 0.0, 3.08), (0.0, -0.006, 3.08), (0.006, 0.0, 3.08), (0.0, 0.006, 3.08)],
    ]
    kit.append_loft(bm_gilt, finial_sections, cap_ends=True, closed_ring=True)

    # Ornate gilt binding collar wrapping the 戈 junction
    kit.append_box(bm_gilt, (0.18, 0.17, 0.46), location=(0.0, 0.0, 2.14), taper=(0.88, 0.88))
    for diag in (-1.0, 1.0):
        kit.append_box(bm_bronze, (0.22, 0.19, 0.050), location=(0.0, 0.0, 2.14), rotation=(0.0, diag * 0.45, 0.0))

    # Sweeping hooked main bronze blade (援) extending outward (-X)
    n_yuan = 10
    yuan_top, yuan_bot, yuan_t = [], [], []
    edge_in, edge_out, edge_t = [], [], []
    ridge_pts, ridge_rads = [], []
    for i in range(n_yuan + 1):
        u = i / n_yuan
        x = -0.06 - 1.69 * u
        z_top = 2.38 + 0.14 * math.sin(math.pi * u) - 0.79 * (u ** 2.32)
        width = 0.51 * ((1.0 - u) ** 0.72) + 0.015
        z_bot = z_top - width

        yuan_top.append((x, 0.0, z_top))
        yuan_bot.append((x, 0.0, z_bot))
        yuan_t.append(0.010 + 0.040 * (1.0 - 0.72 * u))

        edge_in.append((x, 0.0, z_bot + width * 0.22))
        edge_out.append((x - 0.020 * u, 0.0, z_bot - 0.026 * (1.0 - 0.55 * u)))
        edge_t.append(0.007 + 0.016 * (1.0 - 0.60 * u))

        if u <= 0.88:
            ridge_pts.append((x, 0.0, z_top - width * 0.44))
            ridge_rads.append((0.022 * (1.0 - 0.55 * u), 0.048 * (1.0 - 0.55 * u)))

    kit.append_blade_arc(bm_bronze, yuan_top, yuan_bot, yuan_t, mid_bias=0.44)
    kit.append_blade_arc(bm_core, edge_in, edge_out, edge_t, mid_bias=0.45)
    kit.append_tube_curve(bm_gilt, ridge_pts, ridge_rads, sides=6)

    for face in (-1, 1):
        stroke = [Vector(p) + Vector((0,face*(.049-.003*i),0)) for i,p in enumerate(ridge_pts)]
        kit.append_tube_curve(bm_gilt, stroke, [.025-.002*i for i in range(len(stroke))], sides=5)
        kit.append_tube_curve(bm_gilt, [
            (-.102,face*.045,1.88), (-.398,face*.051,2.175), (-.547,face*.045,2.328),
            (-.819,face*.026,2.363), (-1.243,face*.016,2.162)
        ], [.017,.036,.032,.022,.005], sides=5)
        kit.append_tube_curve(bm_rune, [
            (-.237,face*.051,2.315),(-.319,face*.05,2.343),(-.51,face*.04,2.32)
        ], [.008,.034,.007], sides=5)

    # Swept vertical throat blade (胡) + hairline fracture vein
    n_hu = 6
    hu_in, hu_out, hu_t = [], [], []
    for i in range(n_hu + 1):
        u = i / n_hu
        z = 2.04 - 0.82 * u
        x_in = -0.052
        reach = 0.47 * ((1.0 - u) ** 0.85) + 0.06 * math.sin(math.pi * u) + 0.015
        hu_in.append((x_in, 0.0, z))
        hu_out.append((x_in - reach, 0.0, z - 0.02 * u))
        hu_t.append(0.010 + 0.034 * (1.0 - 0.65 * u))
    kit.append_blade_arc(bm_bronze, hu_in, hu_out, hu_t, mid_bias=0.35)

    for k in range(3):
        kit.append_box(bm_gilt, (0.055, 0.10, 0.080), location=(-0.11, 0.0, 1.84 - k * 0.19), taper=(0.8, 0.8))

    vein_pts = [(-0.08, 0.0, 1.86), (-0.22, 0.0, 1.70), (-0.18, 0.0, 1.52), (-0.149, 0.0, 1.382)]
    kit.append_tube_curve(bm_core, vein_pts, [(0.014, 0.036), (0.017, 0.040), (0.014, 0.034), (0.009, 0.024)], sides=5)
    kit.append_box(bm_rune, (0.035, 0.072, 0.20), location=(-0.21, 0.0, 1.66), rotation=(0.0, 0.25, 0.0))

    # Ornamental notched rear butt (内)
    nei_top = [(0.05, 0.0, 2.30), (0.30, 0.0, 2.33), (0.52, 0.0, 2.27), (0.58, 0.0, 2.18)]
    nei_bot = [(0.05, 0.0, 2.04), (0.30, 0.0, 2.02), (0.50, 0.0, 2.07), (0.56, 0.0, 2.12)]
    kit.append_blade_arc(bm_bronze, nei_top, nei_bot, [0.040, 0.038, 0.032, 0.020], mid_bias=0.50)
    kit.append_tube_curve(
        bm_gilt,
        [(0.06, 0.0, 2.30), (0.34, 0.0, 2.33), (0.56, 0.0, 2.20), (0.50, 0.0, 2.06), (0.06, 0.0, 2.04)],
        [(0.020, 0.042)] * 5,
        sides=6,
    )

    kit.finish_bmesh("GeBodyBronze", bm_bronze, bronze, parent=ge, bevel_width=0.0)
    kit.finish_bmesh("GeFittingsGilt", bm_gilt, gilt, parent=ge, bevel_width=0.0)
    kit.finish_bmesh("GeMoltenEdge", bm_core, core_glow, parent=ge, bevel_width=0.0)
    kit.finish_bmesh("GeRuneFissure", bm_rune, rune_glow, parent=ge, bevel_width=0.0)
    return ge


def _build_star_seal(torso, mats):
    """Build majestic pierced Celestial Bagua Seal Mandala (太古镇星法印玉璧) — sleek ancient artifact, zero lunchbox!"""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    stone = mats["BossStoneRuins"]
    rune_glow = mats["BossRuneGlow"]
    core_glow = mats["BossCoreGlow"]

    # Positioned cleanly lower-forward in front of the waist so chest armor & furnace remain 100% unobstructed!
    seal = kit.make_pivot("StarSeal", location=(0.0, -1.48, -0.84), rotation=(0.34, 0.0, 0.0), parent=torso)

    bm_bronze = bmesh.new()
    bm_gilt = bmesh.new()
    bm_rune = bmesh.new()
    bm_stone = bmesh.new()
    bm_core = bmesh.new()

    # 1. Pierced Octagonal Ancient Bronze Bi-Disc Outer Frame (八方镇星青铜璧环, in local X-Y plane so axial spin is Z!)
    n_oct = 8
    r_in, r_out = 0.37, 0.56
    z_half = 0.042
    outer_sections = []
    gilt_outer_rim = []
    gilt_inner_rim = []
    for i in range(n_oct):
        a = (2.0 * math.pi * i) / n_oct + math.pi / 8.0
        ca, sa = math.cos(a), math.sin(a)
        r_mid = 0.5 * (r_in + r_out)
        outer_sections.append([
            (r_in * ca, r_in * sa, -z_half * 0.72),
            (r_mid * ca, r_mid * sa, -z_half * 1.18),
            (r_out * ca, r_out * sa, -z_half * 0.65),
            (r_out * ca, r_out * sa, z_half * 0.65),
            (r_mid * ca, r_mid * sa, z_half * 1.18),
            (r_in * ca, r_in * sa, z_half * 0.72),
        ])
        gilt_outer_rim.append(((r_out + 0.025) * ca, (r_out + 0.025) * sa, 0.0))
        gilt_inner_rim.append(((r_in - 0.015) * ca, (r_in - 0.015) * sa, 0.0))

    kit.append_loft(bm_bronze, outer_sections, cap_ends=False, closed_ring=True, closed_loop=True)
    kit.append_tube_curve(bm_gilt, gilt_outer_rim, [(0.024, 0.032)] * n_oct, sides=6, closed_loop=True)
    kit.append_tube_curve(bm_gilt, gilt_inner_rim, [(0.018, 0.024)] * n_oct, sides=6, closed_loop=True)

    # 8 ceremonial bronze-gilt cardinal/ordinal blade-fin tabs radiating from the octagonal corners
    for i in range(8):
        a = (2.0 * math.pi * i) / 8.0 + math.pi / 8.0
        ca, sa = math.cos(a), math.sin(a)
        is_card = i % 2 == 0
        kit.append_box(
            bm_gilt if is_card else bm_bronze,
            (0.085 if is_card else 0.065, 0.19 if is_card else 0.13, 0.052),
            location=((r_out + 0.09) * ca, (r_out + 0.09) * sa, 0.0),
            rotation=(0.0, 0.0, a - math.pi * 0.5),
            taper=(0.35, 0.45),
        )
        # Delicate inlaid Bagua rune bar on each of the 8 outer faces
        fa = (2.0 * math.pi * i) / 8.0
        fca, fsa = math.cos(fa), math.sin(fa)
        kit.append_box(
            bm_rune,
            (0.18, 0.024, 0.056),
            location=(0.45 * fca, 0.45 * fsa, 0.0),
            rotation=(0.0, 0.0, fa - math.pi * 0.5),
            taper=(0.85, 0.85),
        )

    # 2. Inner Pierced Cross-Spoke Celestial Lattice + Floating Faceted Star-Seal Gem
    for i in range(4):
        a = i * math.pi * 0.5
        ca, sa = math.cos(a), math.sin(a)
        kit.append_tube_curve(
            bm_gilt,
            [(0.14 * ca, 0.14 * sa, 0.0), (0.37 * ca, 0.37 * sa, 0.0)],
            [(0.018, 0.022), (0.026, 0.028)],
            sides=5,
        )

    # Faceted double-pyramidal celestial seal crystal hovering cleanly at the open center
    gem_sections = [
        [(0.008, 0.0, -0.22), (0.0, 0.008, -0.22), (-0.008, 0.0, -0.22), (0.0, -0.008, -0.22)],
        [(0.135, 0.0, 0.0), (0.0, 0.135, 0.0), (-0.135, 0.0, 0.0), (0.0, -0.135, 0.0)],
        [(0.008, 0.0, 0.22), (0.0, 0.008, 0.22), (-0.008, 0.0, 0.22), (0.0, -0.008, 0.22)],
    ]
    kit.append_loft(bm_core, gem_sections, cap_ends=True, closed_ring=True)

    # 3. 4 Slender Floating Rune-Carved Obsidian Prisms Orbiting Outside the Mandala Disc
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        ca, sa = math.cos(ang), math.sin(ang)
        kit.append_ruin_shard(
            bm_stone,
            radius=0.058,
            height=0.38,
            sides=5,
            seed=30 + k,
            location=(0.78 * ca, 0.78 * sa, 0.04 * (1 if k % 2 == 0 else -1)),
            rotation=(0.18 * sa, -0.18 * ca, ang),
        )

    kit.finish_bmesh("StarSealBronze", bm_bronze, bronze, parent=seal, bevel_width=0.0)
    kit.finish_bmesh("StarSealGilt", bm_gilt, gilt, parent=seal, bevel_width=0.0)
    kit.finish_bmesh("StarSealRunes", bm_rune, rune_glow, parent=seal, bevel_width=0.0)
    kit.finish_bmesh("StarSealCore", bm_core, core_glow, parent=seal, bevel_width=0.0)
    kit.finish_bmesh("StarSealShards", bm_stone, stone, parent=seal, bevel_width=0.0)
    return seal


def build_four_arms_and_weapons(torso, mats):
    """Build 4 articulated 2-joint armored arms (Shoulder + Forearm pivots), outward-framed weapons & Celestial Seal."""
    bronze = mats["BossBronzeDark"]
    gilt = mats["BossBronzeGilt"]
    core_glow = mats["BossCoreGlow"]
    rune_glow = mats["BossRuneGlow"]

    # Upper Arms: proud broader stance under the soaring temple-eave pauldrons
    arm_ul = kit.make_pivot("ArmUpperL", location=(-1.48, -0.06, 1.04), rotation=(0.06, 0.16, -0.10), parent=torso)
    arm_ur = kit.make_pivot("ArmUpperR", location=(1.48, -0.06, 1.04), rotation=(0.06, -0.16, 0.10), parent=torso)

    # Lower Arms: channeling ritual energy flanking the Celestial Seal Mandala
    arm_ll = kit.make_pivot("ArmLowerL", location=(-0.94, -0.16, 0.16), rotation=(-0.08, 0.12, 0.12), parent=torso)
    arm_lr = kit.make_pivot("ArmLowerR", location=(0.94, -0.16, 0.16), rotation=(-0.08, -0.12, -0.12), parent=torso)

    # Upper Arm landmarks (notice outward-flared elbows & outward-angled weapon shafts: ZERO head clipping!)
    u_scale = 1.08
    p_el_ul = Vector((-0.38 * u_scale, -0.14 * u_scale, -0.78 * u_scale))
    p_wr_ul = Vector((-0.52 * u_scale, -0.94 * u_scale, -0.96 * u_scale))
    p_palm_ul = Vector((-0.54 * u_scale, -1.20 * u_scale, -1.00 * u_scale))
    # rot_y < 0 tilts +Z weapon finial OUTWARD toward -X (away from HeadCrown!)
    rot_ge = (0.14, -0.24, -0.08)

    p_el_ur = Vector((0.38 * u_scale, -0.14 * u_scale, -0.78 * u_scale))
    p_wr_ur = Vector((0.52 * u_scale, -0.94 * u_scale, -0.96 * u_scale))
    p_palm_ur = Vector((0.54 * u_scale, -1.20 * u_scale, -1.00 * u_scale))
    # rot_y > 0 tilts +Z spear tip OUTWARD toward +X (away from HeadCrown!)
    rot_halberd = (0.14, 0.24, 0.08)

    fore_ul, q_palm_ul = _build_articulated_arm(
        arm_ul, "ForearmUpperL", "ArmUpperL", -1.0, u_scale, False, p_el_ul, p_wr_ul, p_palm_ul, rot_ge, bronze, gilt, rune_glow
    )
    fore_ur, q_palm_ur = _build_articulated_arm(
        arm_ur, "ForearmUpperR", "ArmUpperR", 1.0, u_scale, False, p_el_ur, p_wr_ur, p_palm_ur, rot_halberd, bronze, gilt, rune_glow
    )

    # Lower Arm landmarks computed from TorsoCore-space targets framing redesigned StarSeal at (0, -1.48, -0.84)
    l_scale = 0.84
    fore_lower = {}
    for pivot, f_name, tag, side in [
        (arm_ll, "ForearmLowerL", "ArmLowerL", -1.0),
        (arm_lr, "ForearmLowerR", "ArmLowerR", 1.0),
    ]:
        p_mat = Matrix.Translation(pivot.location) @ pivot.rotation_euler.to_matrix().to_4x4()
        inv_p = p_mat.inverted()
        el_torso = Vector((side * 1.32, -0.44, -0.52))
        wr_torso = Vector((side * 1.12, -1.16, -0.78))
        palm_torso = Vector((side * 0.98, -1.40, -0.80))
        fore_p, _ = _build_articulated_arm(
            pivot,
            f_name,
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
        fore_lower[f_name] = fore_p

    # Attach weapons cleanly to the articulated FOREARM pivots so elbow bends drive weapon swings naturally!
    halberd = _build_halberd(fore_ur, q_palm_ur, rot_halberd, bronze, gilt, core_glow, rune_glow)
    ge = _build_ge(fore_ul, q_palm_ul, rot_ge, bronze, gilt, core_glow, rune_glow)
    seal = _build_star_seal(torso, mats)

    return {
        "ArmUpperL": arm_ul,
        "ArmUpperR": arm_ur,
        "ForearmUpperL": fore_ul,
        "ForearmUpperR": fore_ur,
        "ArmLowerL": arm_ll,
        "ArmLowerR": arm_lr,
        "ForearmLowerL": fore_lower["ForearmLowerL"],
        "ForearmLowerR": fore_lower["ForearmLowerR"],
        "WeaponHalberd": halberd,
        "WeaponGe": ge,
        "StarSeal": seal,
    }
