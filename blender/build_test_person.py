"""웹캠 없이 동작 인식을 시험하기 위한 '가상 사람' 영상을 렌더링합니다.
실행: Blender -b --factory-startup --python blender/build_test_person.py -- <프레임 폴더>
동작 시간표(초)는 tests/fixtures/README.md 참고."""
import bpy, math, sys, os
from mathutils import Vector as V
out = sys.argv[sys.argv.index('--') + 1]
SOFT = os.environ.get('SOFT')  # 발을 살짝만 드는 가벼운 제자리 뛰기 영상(0~3초 가만히, 3초부터 뛰기)
SIDE = os.environ.get('SIDE')  # 2인 대결용: 좌우로 점점 크게 비켜서는 사람만 투명 배경으로 렌더링 (3초부터 2초마다 오른쪽, 왼쪽)
MIX = os.environ.get('MIX')  # 연속·복합 동작: 4 점프 → 5.15 앉기, 8 앉아서 오른쪽, 11 앉아서 왼쪽, 13.5 오른쪽 → 14.65 점프
STAND = os.environ.get('STAND')  # 앉지 않고 비켜서기만 하는 사람과 정말 앉는 사람 구분용. 3초부터 3초마다 (좌우, 앉은 정도, 몸 기울임, 뒤로 물러남)
MOVES = ((-1, 0, 0, 0), (1, .25, .25, 0), (-1, .35, .40, 0), (1, .2, .3, .5), (-1, .65, .1, 0), (1, .8, 0, 0), (-1, 1, 0, 0), (1, 1.2, 0, 0))
SEAT = os.environ.get('SEAT')  # 의자에 앉은 사람: 4 숙이기, 7 두 팔 위로, 9 오른쪽 기울이기, 11.2 왼쪽, 13.4 오른팔 옆으로, 15.6~19 팔 흔들기, 20·21 펀치, 22.2 머리 감싸기, 24.2 작은 움직임(아무 동작도 아님)
AMPS = (.45, .6, .75, .9)
FPS, DUR = (30, 9) if SOFT else (15, 19) if SIDE else (15, 17) if MIX else (15, 27) if STAND else (15, 26) if SEAT else (15, 30)
LIFT, STEPS = (float(SOFT), 3.0) if SOFT else (.30, 2.6)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
def mat(n, c, r=.7):
    m = bpy.data.materials.new(n); m.use_nodes = True
    b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; return m
skin, shirt, pants, hair, dark, shoe, lip = mat('s', (.72, .42, .28)), mat('t', (.75, .08, .07)), mat('p', (.05, .08, .22)), mat('h', (.03, .015, .01)), mat('d', (.01, .01, .01), .3), mat('w', (.8, .8, .8)), mat('l', (.5, .12, .1))
def add(o, m):
    o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    return o
def ball(m, sc):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1); o = bpy.context.object; o.scale = sc; return add(o, m)
def limb(r1, r2, m):
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=1, vertices=24); return add(bpy.context.object, m)
L = {}
for s in 'RL':
    L['ua' + s] = limb(.055, .045, shirt); L['fa' + s] = limb(.042, .032, skin); L['hand' + s] = ball(skin, (.045, .03, .075))
    L['sh' + s] = ball(shirt, (.068,) * 3); L['el' + s] = ball(skin, (.044,) * 3)
    L['th' + s] = limb(.085, .058, pants); L['sn' + s] = limb(.056, .042, pants); L['kn' + s] = ball(pants, (.06,) * 3); L['ft' + s] = ball(shoe, (.05, .13, .045))
torso = ball(shirt, (.19, .115, .31)); chest = ball(shirt, (.195, .12, .17)); hipb = ball(pants, (.165, .115, .13)); neck = limb(.055, .05, skin)
head = [(ball(skin, (.085, .10, .125)), V((0, 0, 0))), (ball(hair, (.092, .10, .10)), V((0, .025, .045))), (ball(skin, (.014, .02, .024)), V((0, -.10, -.01))), (ball(lip, (.03, .01, .008)), V((0, -.088, -.055)))]
for x in (-.034, .034): head += [(ball(shoe, (.016, .008, .010)), V((x, -.09, .022))), (ball(dark, (.008, .006, .009)), V((x, -.097, .022))), (ball(hair, (.02, .006, .004)), V((x, -.093, .048)))]
for x in (-.086, .086): head.append((ball(skin, (.012, .02, .03)), V((x, 0, 0))))
def place(o, a, b):
    d = b - a; o.location = (a + b) / 2; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y'); o.scale = (1, 1, d.length)
def ik(a, b, l1, l2, pole):
    d = b - a; n = min(d.length, l1 + l2 - .001); u = d.normalized(); x = (l1 * l1 - l2 * l2 + n * n) / (2 * n)
    p = pole - u * pole.dot(u); return a + u * x + p.normalized() * math.sqrt(max(0, l1 * l1 - x * x))
def bump(t, a, b, e=.3):  # a~b 사이에서 1, 앞뒤 e초 부드럽게
    f = lambda x: max(0, min(1, x)) ** 2 * (3 - 2 * max(0, min(1, x)))
    return f((t - a) / e) * (1 - f((t - b + e) / e))
def seated(t):
    bow = .96 * bump(t, 4, 5.3, .4) + .2 * bump(t, 24.2, 25, .3); side = -.44 * bump(t, 9, 10.3, .4) + .44 * bump(t, 11.2, 12.5, .4) - .08 * bump(t, 24.4, 25.2, .3)
    c = V((0, 0, .55)); u = V((math.sin(side), -math.sin(bow) * math.cos(side), math.cos(bow) * math.cos(side))); J = {'hip': c, 'ch': c + u * .46, 'u': u}
    up, pump, tuck, out = bump(t, 7, 7.9), bump(t, 15.6, 19), bump(t, 22.2, 23.3), bump(t, 13.4, 14.7); pr, pl = bump(t, 20, 20.6, .15), bump(t, 21, 21.6, .15)
    for s, k in (('R', -1), ('L', 1)):
        J['sh' + s] = sh = J['ch'] + V((k * .185 * math.cos(side), 0, -k * .185 * math.sin(side))); J['hp' + s] = c + V((k * .095, 0, -.02))
        J['kn' + s] = J['hp' + s] + V((k * .05, -.42, .0)); J['an' + s] = J['kn' + s] + V((0, .03, -.42))
        w = V((k * .15, -.34, .62)).lerp(sh + V((k * .05, -.28, -.16 + .2 * k * math.sin(t * 3 * math.pi))), pump)
        w = w.lerp(sh + V((k * .12, 0, .52)), up).lerp(sh + u * .27 + V((-k * .07, .0, .06)), tuck).lerp(sh + V((-k * .06, -.52, .02)), pr if s == 'R' else pl)
        if s == 'R': w = w.lerp(sh + V((k * .54, 0, 0)), out)
        J['wr' + s] = w; J['el' + s] = ik(sh, w, .28, .27, V((k * .6, .5, -.4)))
    return J
def pose(t):
    if SEAT: return seated(t)
    if SIDE: t0, t = t, 0
    run = bump(t, 3, 99) if SOFT else bump(t, 4, 8); sq = bump(t, 13, 14.6, .35)
    jump = sum(max(0, 1 - ((t - c) / .3) ** 2) for c in (9.5, 11.5)) * .30
    dx = -.45 * bump(t, 16, 18, .4) + .45 * bump(t, 19, 21, .4)      # 본인 기준 오른쪽 = 화면 왼쪽(-X)
    if MIX:
        run = 0; sq = max(bump(t, 4.75, 5.7), bump(t, 7.4, 8.6), bump(t, 10.4, 11.6)); jump = sum(max(0, 1 - ((t - c) / .3) ** 2) for c in (4, 14.65)) * .30
        dx = -.45 * bump(t, 7.4, 8.6, .4) + .45 * bump(t, 10.4, 11.6, .4) - .45 * bump(t, 12.9, 13.95, .4); t = 0
    lean = back = 0
    if STAND:
        run = jump = 0; k = [(m, bump(t, 3 + 3 * i, 4.6 + 3 * i, .4)) for i, m in enumerate(MOVES)]; t = 0
        dx, sq, lean, back = (sum(f(m) * w for m, w in k) for f in (lambda m: m[0] * .5, lambda m: m[1], lambda m: m[0] * m[2], lambda m: m[3]))
    if SIDE: dx = sum((k * a) * bump(t0, 3 + 4 * i + o, 4.3 + 4 * i + o, .4) for i, a in enumerate(AMPS) for k, o in ((-1, 0), (1, 2)))
    up, tee = bump(t, 22, 24), bump(t, 25, 27); pr = bump(t, 28, 28.6, .15); pl = bump(t, 29, 29.6, .15)
    ph = t * STEPS * math.tau / 2
    c = V((dx, back, .93 - .36 * sq + jump + .02 * run * abs(math.sin(ph))))
    J = {'hip': c, 'ch': c + V((.46 * math.sin(lean), -.06 * sq, .46 * math.cos(lean)))}
    for s, k in (('R', -1), ('L', 1)):
        J['sh' + s] = J['ch'] + V((k * .185, 0, .0)); J['hp' + s] = c + V((k * .095, 0, -.02))
        lift = run * max(0, math.sin(ph + (0 if k < 0 else math.pi))) * LIFT
        J['an' + s] = V((dx + k * (.11 + .06 * sq), back + lift * .35, .08 + jump * 1.0 + lift))
        J['kn' + s] = ik(J['hp' + s], J['an' + s], .43, .43, V((k * .15, -1, 0)))
        w = V((k * .27, back - .05, c.z - .02))
        sw = math.sin(ph + (math.pi if k < 0 else 0)) * run
        w = w.lerp(J['sh' + s] + V((k * .06, -.25, -.22 + .12 * sw)), max(run, sq)); w.x += 0 if max(run, sq) > .5 else dx
        w = w.lerp(J['sh' + s] + V((k * .22, 0, .48)), up); w = w.lerp(J['sh' + s] + V((k * .54, 0, 0)), tee)
        w = w.lerp(J['sh' + s] + V((-k * .06, -.52, .02)), pr if s == 'R' else pl)
        J['wr' + s] = w; J['el' + s] = ik(J['sh' + s], w, .28, .27, V((k * .4, .6, -.5)))
    return J
def put(t):
    J = pose(t)
    torso.location = J['hip'].lerp(J['ch'], .5); chest.location = J['ch'] + V((0, 0, -.07)); hipb.location = J['hip']
    place(neck, J['ch'] + V((0, 0, .02)), J['ch'] + V((0, 0, .17)))
    for o, d in head: o.location = J['ch'] + V((0, -.02, .27)) + d
    if SEAT:
        q = J['u'].to_track_quat('Z', 'Y'); q = V((0, 0, 1)).rotation_difference(J['u']); place(neck, J['ch'] + J['u'] * .02, J['ch'] + J['u'] * .17)
        for o in (torso, chest): o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = q
        for o, d in head: o.location = J['ch'] + q @ (V((0, -.02, .27)) + d); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = q
    for s in 'RL':
        place(L['ua' + s], J['sh' + s], J['el' + s]); place(L['fa' + s], J['el' + s], J['wr' + s]); L['sh' + s].location = J['sh' + s]; L['el' + s].location = J['el' + s]
        L['hand' + s].location = J['wr' + s] + (J['wr' + s] - J['el' + s]).normalized() * .06
        place(L['th' + s], J['hp' + s], J['kn' + s]); place(L['sn' + s], J['kn' + s], J['an' + s]); L['kn' + s].location = J['kn' + s]; L['ft' + s].location = J['an' + s] + V((0, -.07, -.035))
bpy.ops.mesh.primitive_plane_add(size=12); add(bpy.context.object, mat('fl', (.35, .24, .15)))
bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 1.8, 3), rotation=(math.pi / 2, 0, 0)); add(bpy.context.object, mat('wl', (.55, .56, .52)))
if SEAT:
    for loc, sc in (((0, .05, .38), (.46, .46, .06)), ((0, .27, .68), (.42, .05, .5))): bpy.ops.mesh.primitive_cube_add(size=1, location=loc); bpy.context.object.scale = sc; bpy.context.object.data.materials.append(hair)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); cam.location = (0, -3.6, 1.15); cam.rotation_euler = (math.radians(89), 0, 0); cam.data.lens = 34; S.camera = cam
for loc, e in (((-2, -3, 3.5), 160), ((2.5, -2, 2.5), 80)):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = 2; o = bpy.data.objects.new('l', l); o.location = loc; S.collection.objects.link(o)
    o.rotation_euler = (V((0, 0, 1)) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND').inputs[1].default_value = .5
S.render.resolution_x, S.render.resolution_y = 480, 360; S.render.image_settings.file_format = 'JPEG'
try: S.eevee.taa_render_samples = 8
except Exception as e: print(e)
if SIDE:
    for o in [o for o in S.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0].name in ('fl', 'wl')]: bpy.data.objects.remove(o)
    cam.location.y = -3.3; S.render.resolution_x, S.render.resolution_y = 1280, 720
    S.render.film_transparent = True; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
part, parts = (int(x) for x in (sys.argv[-1].split('/') if '/' in sys.argv[-1] and sys.argv[-1][0].isdigit() else ('0', '1')))
for f in range(part, FPS * DUR, parts):
    put(f / FPS); S.render.filepath = os.path.join(out, f'{f:04d}' + ('.png' if SIDE else '.jpg')); bpy.ops.render.render(write_still=True)
