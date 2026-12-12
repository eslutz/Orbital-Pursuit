"""Author the original OP-04 satellite. Run with Python 3, Pillow and NumPy to regenerate the bundled GLB."""
from collections import defaultdict
from io import BytesIO
import json
from math import sin, cos, tau
from pathlib import Path
import struct

import numpy as np
from PIL import Image, ImageDraw


data = bytearray()
doc = dict(asset={"version":"2.0","generator":"Orbital Pursuit / OP-04"},
           buffers=[], bufferViews=[], accessors=[], images=[], textures=[], materials=[],
           scenes=[{"nodes":[0]}], scene=0, nodes=[{"mesh":0,"name":"OP-04 Surveyor"}], meshes=[])


def push(blob):
    view = dict(buffer=0,byteOffset=len(data),byteLength=len(blob))
    doc['bufferViews'].append(view)
    data.extend(blob)
    data.extend(b'\x00'*(-len(data)%4))
    return len(doc['bufferViews'])-1


def texture(im,fmt='PNG'):
    stream=BytesIO()
    im.save(stream,fmt,quality=93)
    doc['images'].append(dict(bufferView=push(stream.getvalue()),mimeType='image/'+fmt.lower()))
    index=len(doc['textures'])
    doc['textures'].append(dict(source=index))
    return {'index':index}


def material(name,rgb,metal=.4,rough=.39,albedo=None,bump=None):
    props=dict(baseColorFactor=[*(np.array(rgb)/255)**2.2,1],metallicFactor=metal,roughnessFactor=rough)
    if albedo: props['baseColorTexture']=texture(albedo)
    mat=dict(name=name,pbrMetallicRoughness=props)
    if bump: mat['normalTexture']=texture(bump,'JPEG')
    doc['materials'].append(mat)
    return len(doc['materials'])-1


def blanket():
    # Fold and wrinkle field in tangent space for the gold insulation.
    rng=np.random.default_rng(12)
    field=np.zeros((256,256))
    for k in (5,11,16,23,46,73):
        n=Image.fromarray(rng.standard_normal((k,k)).astype('f')).resize((256,256),Image.Resampling.BICUBIC)
        field+=abs(np.asarray(n))*23/k**1.2
    y,x=np.gradient(field)
    a=np.stack([-x,y,np.full_like(x,.29)],axis=-1)
    normal=Image.fromarray((128+127*a/np.linalg.norm(a,axis=2,keepdims=True)).astype('uint8'))
    tint=Image.fromarray(np.clip(field*72+127,140,255).astype('uint8')).convert('RGB')
    p=ImageDraw.Draw(tint)
    p.rectangle((2,2,253,253),outline='#987846',width=3)
    p.rectangle((7,7,248,248),outline='#fffaca',width=3)
    return tint,normal


def photovoltaic():
    im=Image.new('RGB',(512,512),'#192237')
    p=ImageDraw.Draw(im)
    rng=np.random.default_rng(21)
    for y in range(0,512,64):
        for x in range(0,512,128):
            tone=int(rng.normal(0,4))
            p.polygon([(x+4,y+1),(x+122,y+1),(x+126,y+6),(x+126,y+58),(x+122,y+62),
                       (x+5,y+62),(x+1,y+58),(x+1,y+5)],fill=(20,59+tone,144+tone*2),outline='#6b94d0',width=2)
            for t in range(x+8,x+125,5):p.line((t,y+4,t,y+60),fill='#295597')
            for t in [y+16,y+48]:p.line((x+4,t,x+124,t),fill='#486abb')
            p.line((x+64,y+2,x+64,y+62),fill='#9aaedf',width=2)
            for t in (x+6,x+114):p.rectangle((t,y+29,t+8,y+34),'#d2a368')
    return im


core=material('Carbon',(24,32,49),.35)
metal=material('Frame',(169,182,207),.75,.26)
white=material('Ceramic',(219,226,230),.33)
dark=material('Thermal radiator',(54,61,72),.6,.39)
gold=material('Insulation',(255,181,45),.59,.33,*blanket())
brass=material('Brass',(248,176,54),.53,.32)
cell=material('PV array',(255,255,255),.34,.22,photovoltaic())
lens=material('Blue lens',(35,147,242),.54,.13)
glass=material('Lens body',(4,19,58),.51,.17)

surfaces=defaultdict(list)
basis=np.eye(3)
X,Y,Z=basis


def triangle(m,a,b,c,u,v,w,norms=None):
    if norms is None:
        n=np.cross(b-a,c-a)
        norms=[n/np.linalg.norm(n)]*3
    for p,n,uv in zip((a,b,c),norms,(u,v,w)):
        surfaces[m].append([*p,*n,*uv])


def plane(m,c,u,v):
    a,b,e,f=c-u-v,c+u-v,c+u+v,c-u+v
    triangle(m,a,b,e,(0,1),(1,1),(1,0))
    triangle(m,e,f,a,(1,0),(0,0),(0,1))


def box(m,c,size,axes=basis):
    half=np.array(axes)*np.array(size)[:,None]/2
    for i in range(3):
        for side in (-1,1):
            plane(m,c+side*half[i],side*half[i-2],half[i-1])


def rod(m,a,b,r,r2=None,k=10):
    if r2 is None:r2=r
    n=(b-a)/np.linalg.norm(b-a)
    u=np.cross(n,basis[np.argmin(abs(n))])
    u/=np.linalg.norm(u)
    v=np.cross(n,u)
    for i in range(k):
        d,f=[u*cos(j*tau/k)+v*sin(j*tau/k) for j in (i,i+1)]
        j0,j1,j2,j3=a+r*d,a+r*f,b+r2*f,b+r2*d
        st=(0,0),(1,0),(1,1)
        triangle(m,j0,j1,j2,*st,[d,f,f])
        triangle(m,j2,j3,j0,*st,[f,d,d])
        triangle(m,a,j1,j0,*st)
        triangle(m,b,j3,j2,*st)


# Boxy satellite bus with recessed structural ribs and four retractable PV cassettes.
box(core,np.zeros(3),(1.66,1.87,1.66))
for i,normal in enumerate((Z,X,-Z,-X)):
    t=np.cross(Y,normal)
    axes=t,Y,normal
    def part(m,x,y,z,l,h,d):
        box(m,x*t+y*Y+z*normal,(l,h,d),axes)
    part(metal,0,0,.849,1.74,1.86,.052)
    part(gold,0,.69,.883,1.62,.46,.054)
    part(gold,0,-.817,.88,1.59,.155,.045)
    part(dark,0,-.13,.92,1.7,1.24,.08)
    part(core,0,-.13,.96,1.66,1.19,.035)
    for x in (-.398,.398):
        plane(cell,t*x-.13*Y+.981*normal,.385*t,.566*Y)
    for side in (-1,1):
        x=.836*side
        part(white,x,.052,.885,.072,2.24,.116)
        part(metal,0,.485*side-.13,.937,1.74,.03,.044)
        part(white,0,.624*side-.13,.948,1.79,.04,.063)
        part(metal,.82*side,-.129,.965,.04,1.27,.037)
        for h in [.87,.49,-.78,-.97]:
            part(dark,x,h,.948,.089,.089,.026)
            c=x*t+h*Y+.959*normal
            rod(brass,c,c+.031*normal,.024,k=6)
        part(brass,.58*side,.722,.922,.31,.27,.06)
        part(gold,.58*side,.722,.966,.288,.249,.03)
        c=.602*side*t-.78*Y+.952*normal
        rod(metal,c-.125*t,c+.125*t,.05)
        rod(brass,c-.058*t,c+.058*t,.056)
    part(core,0,.73,.922,.661,.31,.07)
    if i in (0,3):
        for j in range(-6,7):part(metal,j*.049,.73,.973,.017,.24,.035)
    else:
        for side in (-1,1):
            c=side*.156*t+.73*Y+.955*normal
            rod(metal,c,c+.047*normal,.108,k=12)
            rod(core,c+.047*normal,c+.081*normal,.092,.111,k=12)
            rod(glass,c+.081*normal,c+.084*normal,.09,k=12)
            rod(lens,c+.084*normal,c+.085*normal,.038,k=12)
    # Corner telemetry antennae and folded booms
    c=.835*t+.9*Y+.88*normal
    rod(metal,c,c+.276*Y,.043)
    rod(brass,c+.234*Y,c+.285*Y,.05)
    a=c+.276*Y
    p=a+.52*Y+.16*(normal+t)
    rod(white,a,p,.011)
    rod(white,p-.035*t,p+.035*t,.017)
    c=-.833*t-1.05*Y+.885*normal
    rod(metal,c,c-.214*Y,.047,.036)
    rod(core,c-.195*Y,c-.237*Y,.05)
    rod(white,c-.238*Y,c-.675*Y,.013)
# Integrated optical head, alignment pins, lower deck and docking ring.
box(metal,.958*Y,(1.79,.052,1.79))
box(gold,1.033*Y,(1.72,.13,1.72))
box(dark,1.117*Y,(1,.08,1))
box(metal,1.166*Y,(.961,.039,.961))
for j in range(4):
    for side in (-1,1):
        t=(X,-X,Z,-Z)[j]
        box(gold,t*.691+np.cross(Y,t)*.367*side+1.1*Y,
            (.316,.059,.713),(t,Y,np.cross(t,Y)))
for i in range(12):
    a=i*tau/12
    c=.453*(sin(a)*X+cos(a)*Z)+1.18*Y
    rod(brass,c,c+.034*Y,.026,k=6)
for m,r,h,start in [(dark,.403,.06,1.179),(white,.365,.056,1.239),(metal,.334,.014,1.295),
                    (core,.325,.015,1.309),(brass,.288,.019,1.324),(glass,.266,.012,1.343),
                    (lens,.239,.004,1.355),(glass,.223,.004,1.359),(lens,.176,.001,1.363),
                    (glass,.163,.001,1.364)]:
    rod(m,start*Y,(start+h)*Y,r,k=48)
for x in (-.62,.62):
    for z in (-.62,.62):
        c=x*X+z*Z+1.112*Y
        rod(dark,c,c+.07*Y,.149,k=8)
        rod(brass,c+.07*Y,c+.132*Y,.109,.125)
        rod(core,c+.132*Y,c+.135*Y,.105)
box(dark,-.96*Y,(1.78,.05,1.78))
for m,r,h,start in [(core,.767,.08,.984),(metal,.74,.066,1.064),(white,.682,.055,1.13),
                    (dark,.655,.007,1.185),(core,.587,.023,1.192),(metal,.47,.081,1.215),
                    (core,.378,.007,1.296),(dark,.317,.027,1.303),(glass,.272,.004,1.33)]:
    rod(m,-start*Y,-(start+h)*Y,r,k=48)
for i in range(16):
    a=i*tau/16
    c=.553*(sin(a)*X+cos(a)*Z)-1.191*Y
    rod(metal,c,c-.054*Y,.026,k=6)


def array(values,kind,code):
    acc=dict(bufferView=push(values.tobytes()),type=kind,componentType=code,count=len(values))
    if kind=='VEC3':
        acc.update(min=values.min(axis=0).tolist(),max=values.max(axis=0).tolist())
    doc['accessors'].append(acc)
    return len(doc['accessors'])-1


parts=[]
for mat,vertices in sorted(surfaces.items()):
    pts,indices=np.unique(np.array(vertices,dtype='<f4'),axis=0,return_inverse=True)
    attr=dict(POSITION=array(pts[:,:3],'VEC3',5126),NORMAL=array(pts[:,3:6],'VEC3',5126),
              TEXCOORD_0=array(pts[:,6:],'VEC2',5126))
    parts.append(dict(attributes=attr,indices=array(indices.ravel().astype('<u2'),'SCALAR',5123),material=mat))
doc['meshes'].append(dict(primitives=parts))
doc['buffers'].append(dict(byteLength=len(data)))
header=json.dumps(doc,separators=(',',':')).encode()
header+=b' '*(-len(header)%4)
glb=struct.pack('<4sIII4s',b'glTF',2,len(data)+len(header)+28,len(header),b'JSON')+header
glb+=struct.pack('<I4s',len(data),b'BIN\x00')+data
Path(__file__).with_name('surveyor.glb').write_bytes(glb)
