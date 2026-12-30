"""게임에 쓰는 3D 모델을 모두 만들어 public/assets/kit.glb 로 내보냅니다.
실행: npm run assets
좌표: Blender Z-up. +Y 가 달리는 방향(three.js 의 -Z)입니다."""
import bpy, math, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {}

def mat(name, hexcol, rough=0.45, metal=0.0, emit=0.0):
    if name in MATS: return MATS[name]
    c = [int(hexcol[i:i+2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = c
        b.inputs['Emission Strength'].default_value = emit
    MATS[name] = m
    return m

def finish(o, m, bevel=0.0, seg=3, smooth=True):
    o.data.materials.append(m)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel:
        md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = seg
        md.limit_method = 'ANGLE'; md.angle_limit = math.radians(40)
        bpy.ops.object.modifier_apply(modifier=md.name)
    if smooth: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
    return o

def box(size, loc, m, bevel=0.04, rot=(0, 0, 0), seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object; o.scale = size
    return finish(o, m, bevel, seg)

def cyl(r, h, loc, m, rot=(0, 0, 0), bevel=0.02, v=24, r2=None):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=loc, rotation=rot, vertices=v)
    else: bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=h, location=loc, rotation=rot, vertices=v)
    return finish(bpy.context.object, m, bevel, 2)

def ball(r, loc, m, scale=(1, 1, 1), seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=seg, ring_count=seg // 2)
    o = bpy.context.object; o.scale = scale
    return finish(o, m)

def prism(pts, depth, loc, m, bevel=0.01):
    """XZ 평면의 다각형을 -Y(카메라 쪽)로 두께를 줘서 만듭니다."""
    n = len(pts)
    v = [(x, 0, z) for x, z in pts] + [(x, -depth, z) for x, z in pts]
    f = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    me = bpy.data.meshes.new('p'); me.from_pydata(v, [], f)
    o = bpy.data.objects.new('p', me); bpy.context.collection.objects.link(o); o.location = loc
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    return finish(o, m, bevel, 2)

def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    o = bpy.context.object
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    o.name = name; o.data.name = name
    return o

ARROW = [(-.13, 0), (-.13, .2), (-.28, .2), (0, .48), (.28, .2), (.13, .2), (.13, 0)]
R90 = math.radians(90)

# ---------- 주인공 (관절별 조각, 원점 = 관절) ----------
hood, hood_d = mat('hoodie', '19B7A6', .75), mat('hoodie_dark', '0E8A80', .8)
cream, navy = mat('cream', 'FFF1D8', .5), mat('navy', '27315F', .7)
orange, yellow = mat('orange', 'FF7A2F', .4), mat('sun', 'FFD23F', .4)
skin, hair = mat('skin', 'F2B98C', .6), mat('hair', '5B3426', .8)
glow = mat('glow', 'FF5FA2', .4, emit=1.2)

join('av_torso', [
    box((.50, .30, .50), (0, 0, .30), hood, .10, seg=5),
    box((.44, .28, .16), (0, 0, .03), navy, .06, seg=4),
    box((.52, .31, .06), (0, 0, .10), hood_d, .025),
    box((.34, .15, .36), (0, -.21, .33), yellow, .06, seg=4),
    box((.24, .05, .14), (0, -.30, .24), orange, .02),
    prism([(math.cos(math.radians(90 + i * 36)) * (.065 if i % 2 == 0 else .028), math.sin(math.radians(90 + i * 36)) * (.065 if i % 2 == 0 else .028)) for i in range(10)], .02, (0, -.285, .42), cream, .003),
    box((.30, .16, .12), (0, -.08, .58), hood_d, .055, seg=4),
])
join('av_head', [
    box((.38, .36, .36), (0, 0, .21), skin, .13, seg=6),
    box((.42, .38, .24), (0, -.025, .33), hair, .10, seg=5),
    box((.40, .14, .24), (0, -.14, .22), hair, .06, seg=4),
    box((.43, .40, .055), (0, 0, .27), orange, .02),
    cyl(.085, .07, (-.215, 0, .19), orange, (0, R90, 0)), cyl(.085, .07, (.215, 0, .19), orange, (0, R90, 0)),
    ball(.028, (-.08, .175, .20), navy), ball(.028, (.08, .175, .20), navy),
])
join('av_upperarm', [box((.15, .16, .30), (0, 0, -.13), hood, .06, seg=5)])
join('av_forearm', [box((.135, .145, .20), (0, 0, -.09), hood, .05, seg=4), box((.15, .16, .04), (0, 0, -.185), hood_d, .015), ball(.082, (0, 0, -.25), skin)])
join('av_thigh', [box((.19, .20, .44), (0, 0, -.20), navy, .07, seg=5)])
join('av_shin', [
    box((.165, .175, .32), (0, 0, -.15), navy, .06, seg=4), box((.17, .18, .05), (0, 0, -.29), cream, .02),
    box((.19, .32, .12), (0, .045, -.36), orange, .05, seg=4), box((.20, .34, .04), (0, .045, -.415), glow, .015)])

# ---------- 장애물 ----------
green, purple = mat('hurdle', '22B14C', .4), mat('block', 'A63DF5', .35)
dark, steel = mat('dark', '2A2D3E', .5), mat('steel', '8C93AD', .35, .4)
white, black = mat('white', 'FFFFFF', .4), mat('black', '15172A', .4)
red, pink = mat('spike', 'FF3B3B', .35), mat('face', 'FF8AC4', .5)
laser = mat('laser', 'FF5533', .3, emit=4)
lime, blue = mat('lime', 'A7E02A', .4), mat('blue', '2F7BFF', .4)

join('ob_hurdle', [box((6, .45, .62), (0, 0, .31), green, .05)] + [prism(ARROW, .05, (x, -.215, .07), yellow) for x in (-2, 0, 2)])
sp = [box((6, .9, .10), (0, 0, .05), dark, .03)]
for i in range(7): sp.append(cyl(.34, .62, ((i - 3) * .82, 0, .40), red, v=4, r2=.01, bevel=0))
join('ob_spikes', sp)
join('ob_block', [box((3.9, 1.0, 3.0), (0, 0, 1.5), purple, .10, seg=4), box((3.4, .06, 2.5), (0, -.50, 1.5), mat('block_in', 'C77BFF', .4), .025)])
join('arrow_big', [prism([(x * 3, (z - .24) * 3) for x, z in ARROW], .10, (0, 0, 0), white, .02)])
teeth = [box((.42, .16, .26), (-1.68 + i * .56, -.42, 1.31), white, .05) for i in range(7)]
join('ob_face', [
    box((6, .9, 2.35), (0, 0, 2.62), pink, .12, seg=4), box((.75, .9, 1.55), (-2.625, 0, .775), pink, .10), box((.75, .9, 1.55), (2.625, 0, .775), pink, .10),
    box((1.15, .10, .95), (-1.1, -.46, 2.75), white, .04), box((1.15, .10, .95), (1.1, -.46, 2.75), white, .04),
    box((.48, .10, .55), (-1.0, -.52, 2.66), black, .04), box((.48, .10, .55), (1.0, -.52, 2.66), black, .04),
    box((1.2, .12, .18), (-1.1, -.50, 3.42), mat('brow', 'C2408A'), .05, (0, math.radians(12), 0)), box((1.2, .12, .18), (1.1, -.50, 3.42), mat('brow', 'C2408A'), .05, (0, math.radians(-12), 0)),
] + teeth)
join('ob_laser', [
    box((.42, .5, 3.0), (-2.79, 0, 1.5), dark, .06), box((.42, .5, 3.0), (2.79, 0, 1.5), dark, .06), box((6, .56, .4), (0, 0, 3.0), dark, .08),
    box((.12, .08, 2.6), (-2.79, -.26, 1.4), yellow, .02), box((.12, .08, 2.6), (2.79, -.26, 1.4), yellow, .02),
] + [cyl(.05, 5.2, (0, 0, z), laser, (0, R90, 0), 0, 10) for z in (1.45, 1.95, 2.45)] +
    [cyl(.12, .14, (x, 0, z), steel, (0, R90, 0)) for x in (-2.55, 2.55) for z in (1.45, 1.95, 2.45)])
join('ob_bot', [
    box((1.5, .8, 1.25), (0, 0, 1.25), blue, .16, seg=4), box((1.1, .7, .75), (0, 0, 2.3), cream, .16, seg=4),
    box((.86, .08, .42), (0, -.35, 2.32), black, .05), box((.16, .05, .20), (-.2, -.40, 2.32), laser, .02), box((.16, .05, .20), (.2, -.40, 2.32), laser, .02),
    cyl(.03, .4, (0, 0, 2.85), steel), ball(.10, (0, 0, 3.08), red),
    cyl(.46, .08, (0, -.42, 1.28), white, (R90, 0, 0)), cyl(.32, .08, (0, -.45, 1.28), red, (R90, 0, 0)), cyl(.15, .08, (0, -.48, 1.28), yellow, (R90, 0, 0)),
    box((.36, .42, 1.0), (-1.02, 0, 1.3), steel, .12, seg=4), box((.36, .42, 1.0), (1.02, 0, 1.3), steel, .12, seg=4),
    ball(.30, (-1.02, -.1, .72), red), ball(.30, (1.02, -.1, .72), red),
    box((.42, .5, .65), (-.4, 0, .33), dark, .08), box((.42, .5, .65), (.4, 0, .33), dark, .08)])

# ---------- 길과 하늘 장식 ----------
tile = [box((6, 3.96, .5), (0, 0, -.25), white, .04, seg=2)]
for i in range(12):
    for j in range(8): tile.append(box((.28, .28, .06), (-2.75 + i * .5, -1.75 + j * .5, .02), white, .025, seg=1))
join('tile', tile)

ring = []
for i in range(16):
    a0 = i / 16 * math.tau
    v, f = [], []
    for s in range(5):
        a = a0 + s / 4 * math.tau / 16
        for t in range(10):
            b = t / 10 * math.tau; r = 1.6 + .24 * math.cos(b)
            v.append((r * math.cos(a), .24 * math.sin(b), r * math.sin(a)))
    for s in range(4):
        for t in range(10): f.append((s * 10 + t, s * 10 + (t + 1) % 10, (s + 1) * 10 + (t + 1) % 10, (s + 1) * 10 + t))
    me = bpy.data.meshes.new('r'); me.from_pydata(v, [], f); o = bpy.data.objects.new('r', me); bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    ring.append(finish(o, red if i % 2 else white))
join('deco_ring', ring)
tr = [box((.12, .12, 5), (x, y, 0), lime, .02, seg=1) for x in (-.4, .4) for y in (-.4, .4)]
for k in range(6):
    z = -2.1 + k * .84; s = 1 if k % 2 else -1
    for y in (-.4, .4): tr.append(box((.08, .08, 1.12), (0, y, z), lime, 0, (0, s * math.radians(45), 0)))
    for x in (-.4, .4): tr.append(box((.08, .08, 1.12), (x, 0, z), lime, 0, (s * math.radians(45), 0, 0)))
join('deco_truss', tr)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
o = bpy.context.object; o.data.materials.append(red); o.data.materials.append(blue)
for p in o.data.polygons: p.material_index = 0 if p.center.z > 0 else 1; p.use_smooth = False
join('deco_ball', [o])
join('deco_step', [box((1.8, .9, .3), (0, 0, 0), white, .06, seg=2)])
s2 = 3.9
join('arch', [box((s2 * 1.45, .7, .5), (sx * s2 / 2, 0, 2 + sz * s2 / 2), white, .06, (0, math.radians(45 * sx * sz), 0)) for sx in (-1, 1) for sz in (-1, 1)])

out = os.path.join(ROOT, 'public', 'assets', 'kit.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_animations=False)
os.makedirs(os.path.join(ROOT, 'blender', 'out'), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, 'blender', 'out', 'kit.blend'))
for o in bpy.data.objects:
    print('ASSET', o.name, 'tris', sum(len(p.vertices) - 2 for p in o.data.polygons), 'dim', [round(x, 2) for x in o.dimensions])
