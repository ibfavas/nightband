"""Build NightBand in a fresh background Blender process. No external textures."""
import json
import struct
from math import cos, sin, pi, radians
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
GLB = ROOT / "public/models/nightband.glb"
GLB.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
rng = np.random.default_rng(1968)


def material(name, rgb, metal=0, rough=.4, pixels=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    if pixels is not None:
        # Bake directly into the UV raster. The packed byte image already uses sRGB.
        h, w, _ = pixels.shape
        img = bpy.data.images.new(name + '_bake', width=w, height=h, alpha=False)
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, :3] = np.clip(pixels / 255, 0, 1)
        img.pixels.foreach_set(rgba.ravel())
        img.update()
        img.pack()
        texture = nodes.new('ShaderNodeTexImage')
        texture.location = (-410, 260)
        texture.image = img
        mat.node_tree.links.new(texture.outputs['Color'], bsdf.inputs['Base Color'])
    mat.diffuse_color = (*rgb, 1)
    return mat


def noise(u, v, w, h):
    grid = rng.normal(size=(h, w))
    x, y = u * w, v * h
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    a, b = x - i, y - j
    a, b = a*a*(3-2*a), b*b*(3-2*b)
    return ((1-a)*grid[j % h, i % w] + a*grid[j % h, (i+1) % w])*(1-b) + (
        (1-a)*grid[(j+1) % h, i % w] + a*grid[(j+1) % h, (i+1) % w])*b


def walnut():
    v, u = np.mgrid[0:1024, 0:2048].astype(np.float32)
    u /= 2048
    v /= 1024
    t = v + .016*noise(u,v,3,5) + .004*noise(u,v,7,11) + .001*noise(u,v,12,33)
    g = 13*noise(u,t,4,34) + 7*noise(u,t,10,97) + 7*noise(u,t,25,430)
    g += 5*noise(u,t,180,640) + 3*rng.normal(size=t.shape)
    g -= 16*np.maximum(0, np.sin(480*t + 5*noise(u,t,2,13)))**7
    g -= 24*np.maximum(0, noise(u,t,110,610)-1.25)
    return [129, 69, 37] + g[:, :, None]*[1, .71, .42]


KNOBS = [('Volume', 85, 20), ('Tone', 146, 20), ('Tuning', 213, 30)]
SWITCHES = [('Power', -35), ('CabinetEQ', 3), ('Drift', 41)]


def alloy():
    # The front is a planar 508 x 218 mm sheet. Bake contact occlusion under
    # fixed bezels and collars, hairlines along the rolling direction, and edge wear.
    y, x = np.mgrid[-109:109:896j, -254:254:2048j]
    grain = rng.normal(0, 3, x.shape) + rng.normal(0, 3, (len(y), 1))
    grain += 4*noise(x/508, y/218, 23, 770)
    grain += 3*noise(x/508, y/218, 10, 10)
    d = np.minimum(254-abs(x), 109-abs(y))
    grain += 19*np.exp(-d/.65)
    for cx, cy, w, h in [(-160,0,180,205), (90,54,312,90), (-1,-30,104,56)]:
        d = np.minimum(d, np.hypot(np.maximum(abs(x-cx)-w/2, 0), np.maximum(abs(y-cy)-h/2, 0)))
    for _, cx, r in KNOBS:
        d = np.minimum(d, np.maximum(np.hypot(x-cx, y+46)-r-2, 0))
    for _, cx in SWITCHES:
        d = np.minimum(d, np.maximum(np.hypot(x-cx, y+81)-8, 0))
    ao = 1 - .47*np.exp(-d/2.4) - .09*np.exp(-d/10)
    return ([199, 185, 153] + grain[:, :, None])*ao[:, :, None]


def speaker():
    y, x = np.mgrid[:1152, :1024]
    x = (x + 8*(y//16 % 2)) % 16 - 8
    y = y % 16 - 8
    r = np.hypot(x, y)
    shading = np.where(r < 5.7, 5, 58 + y*2.4 + x*.65)
    shading += rng.normal(0, 4, x.shape)
    return shading[:, :, None] * [1, .83, .65]


wood = material('oiled_walnut', (.3,.1,.04), .04,.34, walnut())
plate = material('brushed_aluminium', (.6,.52,.41), .64,.39, alloy())
mesh = material('perforated_steel', (.08,.04,.02), .38,.62, speaker())
black = material('black_bakelite', (.018,.014,.012), .15,.26)
rubber = material('rubber', (.009,.008,.007), 0,.76)
bronze = material('bronzed_ribs', (.24,.125,.05), .79,.34)
brass = material('aged_brass', (.63,.365,.128), .84,.28)
edge = material('polished_chamfer', (.87,.62,.31), .87,.19)
chrome = material('nickel', (.59,.55,.47), .85,.22)
ink = material('engraving', (.02,.013,.008), .03,.61)
cream = material('ivory_inlay', (.98,.81,.49), .24,.26)
amber = material('amber_jewel', (1,.17,.012), .13,.15)
glass = material('dial_glass', (.22,.20,.16), .02,.16)
glass.node_tree.nodes.get("Principled BSDF").inputs['Alpha'].default_value = .11
dial = material('tuning_scale', (.10,.046,.015))
meter = material('meter_card', (.82,.62,.35))
red = material('vermilion', (.59,.024,.004))

# Draw in front elevation in millimetres, Z toward listener. Convert once to
# Blender's Z-up meters. Every part's coordinates are relative to its real pivot.
def xyz(x, y, z):
    return Vector((x*.001, -z*.001, y*.001))


class Part:
    def __init__(self, name, pivot=(0,0,0)):
        self.name, self.origin = name, xyz(*pivot)
        self.verts, self.faces, self.uv, self.slots, self.indices, self.smooth = [], [], [], [], [], []

    def loop(self, coords):
        start = len(self.verts)
        self.verts.extend(xyz(*v)-self.origin for v in coords)
        return list(range(start, len(self.verts)))

    def face(self, ids, mat, uv=None, smooth=False):
        self.faces.append(ids)
        if mat not in self.slots:
            self.slots.append(mat)
        self.indices.append(self.slots.index(mat))
        self.uv.extend(uv if uv is not None else [(0,0)]*len(ids))
        self.smooth.append(smooth)

    def join(self, a, b, mat, smooth=False, uv=None):
        for i in range(len(a)):
            j = (i+1) % len(a)
            ids = [a[i],a[j],b[j],b[i]]
            self.face(ids,mat,uv(ids) if uv else None,smooth)

    def finish(self):
        data = bpy.data.meshes.new(self.name.lower())
        data.from_pydata(self.verts, [], self.faces)
        for mat in self.slots:
            data.materials.append(mat)
        data.polygons.foreach_set('material_index',self.indices)
        data.polygons.foreach_set('use_smooth',self.smooth)
        data.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(self.uv,dtype='f').ravel())
        data.update()
        assert not data.validate(), self.name
        obj = bpy.data.objects.new(self.name,data)
        scene.collection.objects.link(obj)
        obj.location = self.origin
        return obj


def panel(part, mat, x,y,z,w,h,depth=0,r=0,b=0,steps=5, angle=0):
    """Rounded sheet, front at z. Edge loops form a rolled bevel."""
    def ring(inset, at):
        pts = []
        for k,(dx,dy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
            for j in range(steps+1 if r else 1):
                a = (k+j/steps)*pi/2
                u = dx*(w/2-r) + (r-inset)*cos(a)
                v = dy*(h/2-r) + (r-inset)*sin(a)
                pts.append((x+u*cos(angle)-v*sin(angle), y+u*sin(angle)+v*cos(angle), at))
        return part.loop(pts)

    def uv(ids):
        vs = [(part.verts[i]+part.origin)*1000 for i in ids]
        if mat == wood and max(p.y for p in vs)-min(p.y for p in vs) > 2:
            if (max(p.x for p in vs)-min(p.x for p in vs)) < 2:
                return [(.5+p.z/h, p.y/depth) for p in vs]
            return [(.5+p.x/w, p.y/depth) for p in vs]
        return [(.5+(p.x-x)/w, .5+(p.z-y)/h) for p in vs]

    if depth:
        last = ring(b,z-depth)
        part.face(last[::-1],mat,uv(last[::-1]))
        for inset, at in ([(.29*b,z-depth+.29*b),(0,z-depth+b),(0,z-b),(.29*b,z-.29*b),(b,z)] if b else [(0,z)]):
            cur = ring(inset,at)
            part.join(last,cur,mat,True,uv)
            last = cur
    else:
        last = ring(0,z)
    part.face(last,mat,uv(last))


def turned(part, mat, x,y,z, profile, n=48, flutes=0, vertical=False):
    # Radius, height pairs ordered back to front. Sharp flutes alternate crests.
    rings = []
    for radius, at in profile:
        def point(i):
            a = 2*pi*i/n
            r = radius - (flutes if i % 2 else 0)
            u, v = r*cos(a), r*sin(a)
            return (x+u,y+at,z-v) if vertical else (x+u,y+v,z+at)
        cur = part.loop(point(i) for i in range(n))
        if rings:
            part.join(rings[-1],cur,mat,not flutes)
        rings.append(cur)
    part.face(rings[0][::-1],mat)
    part.face(rings[-1],mat)


def label(part, text, x,y,z,size,mat,spacing=1.2):
    font = bpy.data.curves.new('type', 'FONT')
    font.body, font.size, font.space_character = text, size*.001, spacing
    font.align_x, font.align_y = 'CENTER', 'CENTER'
    font.resolution_u = 3
    font.offset = .00010
    obj = bpy.data.objects.new('type',font)
    scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    letters = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    face = part.loop((x+v.co.x*1000,y+v.co.y*1000,z) for v in letters.vertices)
    for f in letters.polygons:
        part.face([face[i] for i in f.vertices],mat)
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(letters)
    bpy.data.curves.remove(font)


body = Part('Radio_Chassis',(0,0,-82))
panel(body,wood,0,0,0,540,250,176,16,5,10)
panel(body,rubber,0,0,1.3,517,227,2,9,.8)
panel(body,brass,0,0,2.8,514,224,2,8,.75)
panel(body,ink,0,0,3.6,511,221,1.2,7,.45)
panel(body,plate,0,0,5,508,218,2,6,.8)
for x in [-207,207]:
    for z in [-24,-148]:
        turned(body,rubber,x,-139,z,[(15,0),(17,2),(18,12),(17,15)],32,vertical=True)
for x in [-245,245]:
    for y in [-101,101]:
        turned(body,ink,x,y,5,[(3.3,0),(3.5,.35)],24)
        turned(body,brass,x,y,5,[(3,.3),(2.9,.9),(2.3,1.3)],24)
        panel(body,ink,x,y,6.33,4.5,.65,angle=x*y/18000)

# Recessed grille, fine perforations behind bronzed vertical extrusions.
panel(body,black,-156,0,6,170,202,1.6,5,.7)
panel(body,bronze,-156,0,7,168,200,1.4,4,.5)
panel(body,mesh,-156,0,7.2,164,196,r=3)
for x in range(-234,-77,6):
    panel(body,bronze,x,0,10,1.45,196,3,.68,.4,2)
panel(body,brass,-156,-56,11.5,113,23,2,2,.6)
panel(body,black,-156,-56,12,111,21,1,1.4,.35)
label(body,'NIGHTBAND',-147,-56,12.1,11.8,cream,1.28)
turned(body,edge,-201,-56,12,[(6,0),(6,1),(5.1,1.9)],40)
turned(body,ink,-201,-56,13,[(5,0),(4.7,1)],40)
lamp = Part('Pilot_Lamp',(-201,-56,14))
turned(lamp,amber,-201,-56,13.7,[(4.2,0),(4,1.5),(3.4,2.6),(2,3.3),(.5,3.55)],40)
lamp.finish()


def bezel(x,y,w,h):
    # Open rectangular frame with a bevel on the outer and inner lips.
    def rim(inset,z):
        pts = []
        for i,(dx,dy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
            for j in range(7):
                a = (i+j/6)*pi/2
                r = max(1,6-inset*.68)
                pts.append((x+dx*(w/2-inset-r)+r*cos(a), y+dy*(h/2-inset-r)+r*sin(a), z))
        return body.loop(pts)
    last = rim(0,4.9)
    for inset,z,mat in [(0,8,black),(.8,10,bronze),(1.6,10.5,edge),(2.3,10.6,brass),
                        (2.6,10.8,black),(4.8,11,black),(6,9.6,black),(6.4,9,bronze),(6.7,5.1,ink)]:
        cur = rim(inset,z)
        body.join(last,cur,mat,True)
        last = cur


bezel(90,54,312,90)
bezel(-1,-30,104,56)
for name, mat, x,y,z,w,h,thick in [
    ('Dial_Backplate',dial,90,54,6,300,78,0),
    ('Dial_Glass',glass,90,54,8,300,78,.65),
    ('VU_Backplate',meter,-1,-30,6,92,44,0)]:
    p = Part(name,(x,y,z-thick/2))
    panel(p,mat,x,y,z,w,h,thick)
    p.finish()
needle = Part('Needle_VU',(-1,-49,7))
panel(needle,ink,-1,-32,7.2,.94,34,.45)
panel(needle,red,-1,-18.5,7.24,1,7)
turned(needle,black,-1,-49,7,[(3,0),(3,.6),(2.5,1)],32)
needle.finish()

for name,x,r in KNOBS:
    y = -46
    big = name == 'Tuning'
    n = 96 if big else 64
    for i in range(41):
        a = radians(-140+7*i)
        length = 4.6 if i%5 == 0 else 2
        d = r + 4.5 + length/2
        panel(body,ink,x+sin(a)*d,y+cos(a)*d,5.08,.8 if i%5==0 else .45,length,angle=-a)
    label(body,name.upper(),x,-91,5.1,7.3,ink,1.22)
    turned(body,black,x,y,5,[(r+1,0),(r+2,1),(r+2,3),(r+1,4)],n)
    turned(body,brass,x,y,8,[(r+1,0),(r+1.2,1),(r,1.7)],n)
    knob = Part('Knob_'+name,(x,y,10))
    height = 25 if big else 19
    turned(knob,black,x,y,9,[(r-.9,0),(r,1.6),(r,height-3),(r-1,height)],n)
    turned(knob,black,x,y,9,[(r+.15,2),(r+.85,3),(r+.85,height-3),(r+.15,height-2)],n*2,1.08)
    z = 9+height
    turned(knob,edge,x,y,z,[(r-1,-.3),(r-1.1,.6),(r-2,1.3)],n)
    turned(knob,brass,x,y,z,[(r-2.1,1.2),(r-2.4,1.55),(r-3,1.75)],n)
    turned(knob,black,x,y,z,[(r-3.6,1.7),(r-4.6,2.65),(r-5,2.8)],n)
    turned(knob,bronze,x,y,z,[(r-6.8,2.8),(r-7,2.94)],n)
    turned(knob,black,x,y,z,[(r-7.3,2.93),(r-7.5,3.1)],n)
    panel(knob,cream,x,y+r*.68,z+3.25,1.85,r*.39,.5,.6,.15,2)
    knob.finish()

for name,x in SWITCHES:
    y = -81
    label(body,'CABINET' if name == 'CabinetEQ' else name.upper(),x,-64,5.11,6.2,ink)
    turned(body,ink,x,y,5,[(8.5,0),(8.5,1)],32)
    turned(body,chrome,x,y,6,[(8,0),(8,1),(7.3,1.5)],40)
    turned(body,brass,x,y,7,[(7.5,0),(7.5,3),(6.6,3.6)],6)
    turned(body,black,x,y,10,[(5,0),(4,1.8)],32)
    toggle = Part('Switch_'+name,(x,y,11))
    turned(toggle,chrome,x,y,11,[(3.3,-1),(3,1),(2,3),(2.6,10),(3.45,18),(3.45,20),(3,21),(2,21.5)],24)
    toggle.finish()

body.finish()
triangles = sum(sum(len(f.vertices)-2 for f in obj.data.polygons) for obj in scene.objects)
print('NightBand triangles:', triangles, flush=True)
for obj in scene.objects:
    assert tuple(obj.scale) == (1,1,1) and not any(obj.rotation_euler)
    assert all(f.area > 0 for f in obj.data.polygons), obj.name
    if obj.name.endswith('Backplate') or obj.name == 'Dial_Glass':
        assert all((f.normal.y < -.999) for f in obj.data.polygons[-1:])
        assert set(tuple(round(c,5) for c in uv.uv) for uv in obj.data.uv_layers.active.data) == {(0,0),(0,1),(1,0),(1,1)}
assert 25000 <= triangles <= 50000
scene.name = 'NightBand'
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender/nightband_scene.blend'), compress=True)
bpy.ops.export_scene.gltf(filepath=str(GLB), export_format='GLB', export_yup=True,
    export_image_format='JPEG', export_jpeg_quality=92,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_draco_position_quantization=16, export_draco_texcoord_quantization=14,
    export_draco_normal_quantization=12, export_animations=False)
with GLB.open('rb') as f:
    f.seek(12)
    length, = struct.unpack('<I',f.read(4))
    f.read(4)
    doc = json.loads(f.read(length))
    assert 'KHR_draco_mesh_compression' in doc['extensionsRequired']
    assert {n['name'] for n in doc['nodes']} == {o.name for o in scene.objects}
print('Verified', GLB, GLB.stat().st_size, 'bytes')
