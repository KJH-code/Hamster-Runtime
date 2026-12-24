import bpy,bmesh,sys,math,numpy as np
from mathutils import Vector,Matrix
A=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
OUT,RW,SPP,HM=A[0],int(A[1]),int(A[2]),float(A[3])
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;col=sc.collection;rng=np.random.default_rng(4)
def lin(h,k=1.):
    c=np.array([int(h[i:i+2],16)/255 for i in (1,3,5)]);c=np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)*k;return (*c,1.)
def mat(name,color=None,rough=.5,metal=0,coat=0,sheen=0,emit=0,attr=None,sss=0,bump=None):
    m=bpy.data.materials.new(name);m.use_nodes=True;N=m.node_tree.nodes;L=m.node_tree.links;b=next(n for n in N if n.type=='BSDF_PRINCIPLED')
    if color is not None:b.inputs['Base Color'].default_value=color
    b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;b.inputs['Coat Weight'].default_value=coat;b.inputs['Coat Roughness'].default_value=.15;b.inputs['Sheen Weight'].default_value=sheen
    if sss:b.inputs['Subsurface Weight'].default_value=sss;b.inputs['Subsurface Radius'].default_value=(.12,.05,.03)
    if emit:b.inputs['Emission Color'].default_value=color;b.inputs['Emission Strength'].default_value=emit
    if attr:a=N.new('ShaderNodeAttribute');a.attribute_name=attr;L.new(a.outputs['Color'],b.inputs['Base Color'])
    if bump:
        w=N.new('ShaderNodeTexWave');w.inputs['Scale'].default_value=bump[0];w.inputs['Distortion'].default_value=bump[2];tc=N.new('ShaderNodeTexCoord');L.new(tc.outputs['Object'],w.inputs['Vector']);bp=N.new('ShaderNodeBump');bp.inputs['Strength'].default_value=bump[1];bp.inputs['Distance'].default_value=.02;L.new(w.outputs['Fac'],bp.inputs['Height']);L.new(bp.outputs['Normal'],b.inputs['Normal'])
    return m
def wood(name,li,da,gr,seed,axis=0):
    m=mat(name,rough=.42,coat=.25);N=m.node_tree.nodes;L=m.node_tree.links;b=next(n for n in N if n.type=='BSDF_PRINCIPLED')
    tc=N.new('ShaderNodeTexCoord');mp=N.new('ShaderNodeMapping');mp.inputs['Location'].default_value=(seed*3.7,seed*1.3,seed*2.1);mp.inputs['Scale'].default_value=(.35,1.2,1.7) if axis==0 else (1.7,1.2,.35);L.new(tc.outputs['Object'],mp.inputs['Vector'])
    n=N.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=1.6;n.inputs['Detail'].default_value=5;n.inputs['Distortion'].default_value=.6;L.new(mp.outputs[0],n.inputs['Vector'])
    ma=N.new('ShaderNodeMath');ma.operation='MULTIPLY';ma.inputs[1].default_value=15;L.new(n.outputs[0],ma.inputs[0]);si=N.new('ShaderNodeMath');si.operation='SINE';L.new(ma.outputs[0],si.inputs[0])
    r=N.new('ShaderNodeValToRGB');e=r.color_ramp.elements;e[0].position=0.;e[0].color=lin(gr);e[1].position=1.;e[1].color=lin(li);x=e.new(.42);x.color=lin(da);mr=N.new('ShaderNodeMapRange');mr.inputs[1].default_value=-1.4;mr.inputs[2].default_value=.55;L.new(si.outputs[0],mr.inputs[0]);L.new(mr.outputs[0],r.inputs[0])
    f=N.new('ShaderNodeTexNoise');f.inputs['Scale'].default_value=26;mp2=N.new('ShaderNodeMapping');mp2.inputs['Scale'].default_value=(.12,1,1) if axis==0 else (1,1,.12);L.new(tc.outputs['Object'],mp2.inputs[0]);L.new(mp2.outputs[0],f.inputs['Vector'])
    mx=N.new('ShaderNodeMixRGB');mx.blend_type='MULTIPLY';mx.inputs[0].default_value=.35;L.new(r.outputs[0],mx.inputs[1]);L.new(f.outputs[0],mx.inputs[2]);g=N.new('ShaderNodeGamma');g.inputs[1].default_value=1.0;L.new(mx.outputs[0],g.inputs[0]);L.new(g.outputs[0],b.inputs['Base Color'])
    bp=N.new('ShaderNodeBump');bp.inputs['Strength'].default_value=.22;bp.inputs['Distance'].default_value=.02;L.new(f.outputs[0],bp.inputs['Height']);L.new(bp.outputs[0],b.inputs['Normal']);return m
def obj(name,V,F,m=None,smooth=False):
    me=bpy.data.meshes.new(name);me.from_pydata([tuple(v) for v in V],[],F);me.update();o=bpy.data.objects.new(name,me);col.objects.link(o)
    if m:me.materials.append(m)
    if smooth:me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def sph(loc,s,m,par=None,rot=(0,0,0),seg=40):
    bm=bmesh.new();bmesh.ops.create_uvsphere(bm,u_segments=seg,v_segments=seg//2,radius=1);me=bpy.data.meshes.new('s');bm.to_mesh(me);bm.free();me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));me.materials.append(m);o=bpy.data.objects.new('s',me);col.objects.link(o);o.location=loc;o.scale=s if hasattr(s,'__len__') else (s,)*3;o.rotation_euler=rot
    if par:o.parent=par
    return o
def sweep(P,r,seg=36,up=(0,1,0),cap=False,ry=None,twist=None):
    P=np.asarray(P,float);T=np.gradient(P,axis=0);T/=np.linalg.norm(T,axis=1)[:,None];U=np.tile(np.asarray(up,float),(len(P),1));U-=(U*T).sum(1)[:,None]*T;U/=np.linalg.norm(U,axis=1)[:,None];N=np.cross(T,U);r=np.broadcast_to(r,(len(P),));ry=r if ry is None else np.broadcast_to(ry,(len(P),))
    a=np.linspace(0,2*np.pi,seg,endpoint=False);V=(P[:,None]+N[:,None]*(np.cos(a)[None,:,None]*r[:,None,None])+U[:,None]*(np.sin(a)[None,:,None]*ry[:,None,None])).reshape(-1,3)
    F=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(len(P)-1) for j in range(seg)]
    if cap:F+=[tuple(range(seg))[::-1],tuple((len(P)-1)*seg+j for j in range(seg))]
    return V,F
# ---------- 재질 (색은 게임의 THEME)
WD=[('#9fd8c1','#7bbba2','#5d9c84'),('#f4b9a0','#d99a80','#bb7c62'),('#c7b5ea','#a895cf','#8a77b2'),('#a9cdf0','#86afd6','#6691ba'),('#f2d58b','#d7b96c','#b99c51')]
def sat(h,k=1.35):
    c=np.array([int(h[i:i+2],16) for i in (1,3,5)],float);g=c.mean();c=np.clip(g+(c-g)*k,0,255);return '#%02x%02x%02x'%tuple(int(v) for v in c)
gm=bpy.data.materials.new('glass');gm.use_nodes=True;N=gm.node_tree.nodes;L=gm.node_tree.links;N.clear();o_=N.new('ShaderNodeOutputMaterial');mi=N.new('ShaderNodeMixShader');tr=N.new('ShaderNodeBsdfTransparent');tr.inputs[0].default_value=(.90,.97,1,1);gl=N.new('ShaderNodeBsdfGlossy');gl.inputs['Roughness'].default_value=.10;fr=N.new('ShaderNodeLayerWeight');fr.inputs['Blend'].default_value=.32;mr=N.new('ShaderNodeMapRange');mr.inputs[3].default_value=.03;mr.inputs[4].default_value=.80;L.new(fr.outputs['Facing'],mr.inputs[0]);L.new(mr.outputs[0],mi.inputs[0]);L.new(tr.outputs[0],mi.inputs[1]);L.new(gl.outputs[0],mi.inputs[2]);L.new(mi.outputs[0],o_.inputs[0])
ring=mat('ring',lin('#ffd21f'),.28,coat=.6);brass=mat('brass',lin('#ffc02e'),.30,.35,coat=.6);brassd=mat('brassd',lin('#c98318'),.34,.4,coat=.4);motor=mat('motor',lin('#f07a24'),.32,coat=.6);green=mat('sensor',lin('#53e26b'),.3,emit=1.6)
black=mat('eye',(.006,.004,.004,1),.06,coat=1.);white=mat('w',(1,1,1,1),.3,emit=1.2);pink=mat('pink',lin('#f59aae'),.5,sss=.25);skin=mat('skin',lin('#f7b9ad'),.5,sss=.25);mouth=mat('mouth',lin('#8a2f2a'),.5);tooth=mat('tooth',lin('#fffaf0'),.3);fur=mat('fur',rough=.75,sheen=.5,attr='Col')
SC=[mat('red',lin('#ec3636'),.8,sheen=.6,bump=(9,1.,.4)),mat('blue',lin('#2f7df0'),.8,sheen=.6,bump=(9,1.,.4))]
# ---------- 쌓은 테트로미노
PCS=[([(12,5),(12,4),(11,4),(10,4)],3,1),([(9,4),(9,3),(8,3),(8,2)],1,1),([(7,2),(6,2),(5,2),(5,1)],2,1),([(4,1),(3,1),(2,1),(1,1)],0,1),
 ([(1,0),(2,0),(3,0),(4,0)],4,0),([(5,0),(6,0),(6,1),(7,1)],1,0),([(7,0),(8,0),(8,1),(9,1)],3,0),([(9,0),(10,0),(10,1),(11,1)],0,0),([(11,0),(12,0),(13,0),(13,1)],2,0),([(9,2),(10,2),(10,3),(11,3)],4,0),([(12,1),(12,2),(12,3),(11,2)],0,0)]
def path():
    c=[(12.5,7.6),(12.5,5.5),(12.5,4.5),(11.5,4.5),(10.5,4.5),(9.5,4.5),(9.5,3.5),(8.5,3.5),(8.5,2.5),(7.5,2.5),(6.5,2.5),(5.5,2.5),(5.5,1.5),(4.5,1.5),(3.5,1.5),(2.5,1.5),(1.5,1.5),(.82,1.5)]
    P=[];c=[np.array(p) for p in c]
    for i,p in enumerate(c):
        if i in (0,len(c)-1):P.append(p);continue
        a=c[i-1]-p;b=c[i+1]-p;a/=np.linalg.norm(a);b/=np.linalg.norm(b)
        if abs(a@b)>.9:P+= [p]
        else:
            ce=p+(a+b)*.5
            for t in np.linspace(0,np.pi/2,14):P.append(ce-b*.5*np.cos(t)-a*.5*np.sin(t))
    P=np.array(P);d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))];s=np.linspace(0,d[-1],420);x=np.interp(s,d,P[:,0]);z=np.interp(s,d,P[:,1]);return np.stack([x,np.full_like(x,-.5),z],1),s
PP,PS=path()
V,F=sweep(PP,.385,40,cap=True);cut=obj('cut',V,F);cut.hide_render=True;cut.hide_viewport=False
bm=bmesh.new();bm.from_mesh(cut.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(cut.data);bm.free()
for i,(cells,c,tb) in enumerate(PCS):
    S=set(cells);bm=bmesh.new();vs={}
    def gv(x,y,z):
        k=(x,y,z)
        if k not in vs:vs[k]=bm.verts.new((x,y,z))
        return vs[k]
    for (x,z) in cells:
        q=lambda *p:bm.faces.new([gv(*t) for t in p])
        q((x,-.5,z),(x+1,-.5,z),(x+1,-.5,z+1),(x,-.5,z+1));q((x,.5,z+1),(x+1,.5,z+1),(x+1,.5,z),(x,.5,z))
        if (x-1,z) not in S:q((x,.5,z),(x,-.5,z),(x,-.5,z+1),(x,.5,z+1))
        if (x+1,z) not in S:q((x+1,-.5,z),(x+1,.5,z),(x+1,.5,z+1),(x+1,-.5,z+1))
        if (x,z-1) not in S:q((x,.5,z),(x+1,.5,z),(x+1,-.5,z),(x,-.5,z))
        if (x,z+1) not in S:q((x,-.5,z+1),(x+1,-.5,z+1),(x+1,.5,z+1),(x,.5,z+1))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bmesh.ops.dissolve_limit(bm,angle_limit=.01,verts=bm.verts,edges=bm.edges)
    me=bpy.data.meshes.new('p%d'%i);bm.to_mesh(me);bm.free();o=bpy.data.objects.new('p%d'%i,me);col.objects.link(o);w=max(x for x,_ in cells)-min(x for x,_ in cells)>=max(z for _,z in cells)-min(z for _,z in cells)
    me.materials.append(wood('wd%d'%i,sat(WD[c][0]),sat(WD[c][1]),sat(WD[c][2]),i+1,0 if w else 2))
    if tb:
        b=o.modifiers.new('b','BOOLEAN');b.object=cut;b.operation='DIFFERENCE';b.solver='EXACT'
    b=o.modifiers.new('v','BEVEL');b.width=.055;b.segments=4;b.limit_method='ANGLE';b.angle_limit=.9;b.harden_normals=False
    me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));w=o.modifiers.new('n','WEIGHTED_NORMAL')
# ---------- 유리 튜브와 노란 이음매
V,F=sweep(PP,.36,48);obj('tube',V,F,gm,True)
def at(x,z):return int(np.argmin((PP[:,0]-x)**2+(PP[:,2]-z)**2))
for x,z in [(10,4.5),(8,2.5),(5,1.5),(.86,1.5),(12.5,6)]:
    i=at(x,z);i=min(max(i,2),len(PP)-3);t=PP[i+1]-PP[i-1];t/=np.linalg.norm(t);Q=np.array([PP[i]+t*u for u in np.linspace(-.085,.085,7)]);r=.385+.045*np.sqrt(np.clip(1-np.linspace(-1,1,7)**4,0,1));V,F=sweep(Q,r,56);V2,F2=sweep(Q,.355,56);V=np.r_[V,V2];n=7*56;F=F+[tuple(k+n for k in f)[::-1] for f in F2]+[(j,(j+1)%56,n+(j+1)%56,n+j)[::-1] for j in range(56)]+[(6*56+j,6*56+(j+1)%56,n+6*56+(j+1)%56,n+6*56+j) for j in range(56)];obj('ring',V,F,ring,True)
# ---------- 기어
def gear(x,z,m,phase=0,r=.5,teeth=10,th=.16,y=-.66,hub=brassd):
    P=[];k=teeth*24
    for i in range(k):
        a=2*np.pi*i/k;u=(i%24)/24;h=np.clip((.5-abs(u-.5))*9-1.6,0,1);R=r*(.86+.24*h);P.append((R*np.cos(a),R*np.sin(a)))
    V=[(p[0],-th/2,p[1]) for p in P]+[(p[0],th/2,p[1]) for p in P];hr=r*.62;V+=[(hr*np.cos(2*np.pi*i/k),-th/2,hr*np.sin(2*np.pi*i/k)) for i in range(k)]+[(hr*np.cos(2*np.pi*i/k),-th/2+.05,hr*np.sin(2*np.pi*i/k)) for i in range(k)]
    F=[(i,(i+1)%k,k+(i+1)%k,k+i) for i in range(k)]+[(i,2*k+i,2*k+(i+1)%k,(i+1)%k) for i in range(k)]+[(2*k+i,3*k+i,3*k+(i+1)%k,2*k+(i+1)%k) for i in range(k)]+[tuple(3*k+i for i in range(k))]
    o=obj('gear',V,F,m);bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(o.data);bm.free();b=o.modifiers.new('v','BEVEL');b.width=.012;b.segments=2;b.limit_method='ANGLE';o.location=(x,y,z);o.rotation_euler=(0,phase,0)
    h=sph((x,y-th*.3,z),(r*.24,.10,r*.24),hub)
    for a in range(5):
        q=phase+a*2*np.pi/5;sph((x+r*.43*np.cos(q),y-th/2+.05,z-r*.43*np.sin(q)),(r*.075,.03,r*.075),hub,seg=16)
tt=np.pi/10
gear(6.5,1.5,brass,0);gear(7.5,1.5,brass,tt);gear(8.5,1.5,motor,0,hub=brass);gear(7.5,.5,brass,0);gear(10.5,2.5,brass,0);gear(11.5,2.5,brass,tt);gear(10.5,3.5,motor,tt,hub=brass);gear(4.05,.5,brass,.2)
for x,z in [(10.95,4.5),(4.42,1.5)]:
    o=sph((x,-.5,z-.335),(.27,.2,.045),green);
# ---------- 햄스터
FU,FD,BE=np.array(lin('#efab58')[:3]),np.array(lin('#b8732c')[:3]),np.array(lin('#fff4e0')[:3])
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def shape(d):
    x,y,z=d.T;r=1+.09*np.exp(-(((np.abs(x)-.62)/.3)**2+((z+.05)/.28)**2))*ss(.2,-.5,y)-.03*ss(.5,1,z);return d*r[:,None]*np.array([1.05,.96,.98])
def colr(d):
    x,y,z=d.T;b=ss(-.02,.24,(-y)*.62-z*.62-.20-np.abs(x)*.12);ch=np.exp(-(((np.abs(x)-.44)/.24)**2+((z+.02)/.18)**2))*ss(0,-.5,y);b=np.maximum(b,ss(.25,.6,ch));mz=np.exp(-((x/.2)**2+((z-.12)/.17)**2))*ss(0,-.5,y);b=np.maximum(b,ss(.35,.75,mz));dk=ss(.45,.95,z)*np.exp(-(x/.22)**2)*.85+ss(.2,.9,y)*.35
    c=FU+(FD-FU)*np.clip(dk,0,1)[:,None];return c+(BE-c)*b[:,None]
def ham(loc,s,rot,sc,pose='run',nh=10000,tail='down',look=0,happy=False):
    nh=int(nh*HM);e=bpy.data.objects.new('ham',None);col.objects.link(e);e.location=loc;e.scale=(s,)*3;e.rotation_euler=rot
    bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=5,radius=1);D=np.array([v.co for v in bm.verts]);S=shape(D)
    for v,p in zip(bm.verts,S):v.co=p
    me=bpy.data.meshes.new('b');bm.to_mesh(me);bm.free();me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));at_=me.color_attributes.new('Col','FLOAT_COLOR','POINT');at_.data.foreach_set('color',np.c_[colr(D),np.ones(len(D))].astype(np.float32).ravel());me.materials.append(fur);o=bpy.data.objects.new('b',me);col.objects.link(o);o.parent=e
    def on(x,z,out=0):
        y=-math.sqrt(max(0,1-x*x-z*z));p=shape(np.array([[x,y,z]]))[0];return p*(1+out)
    ex,ez=.37,.30;hole=[(ex,ez,.20),(-ex,ez,.20),(0,.13,.10)]
    for q in (-1,1):
        p=on(q*ex,ez,-.035);sph(p,(.150,.11,.165),black,e,(0,0,q*.35));sph(p+np.array([-.045+look,-.098,.065]),.036,white,e,seg=16);sph(p+np.array([.05+look,-.092,-.05]),.017,white,e,seg=12)
        sph((q*.62,.02,.80),(.29,.13,.29),mat('ear',lin('#c98645'),.7,sheen=.5),e,(.15,q*.32,q*-.35));sph((q*.615,-.075,.80),(.19,.09,.19),pink,e,(.15,q*.32,q*-.35))
        if pose=='jump':ar=[(q*1.0,-.42,.26),(q*1.12,-.50,.40)]
        elif pose=='peek':ar=[(q*.60,-.92,-.28),(q*.60,-1.02,-.20)]
        else:ar=[(q*.52,-.88,-.40),(q*.50,-.98,-.44)]
        sph(ar[0],(.17,.15,.20),mat('arm',lin('#efab58'),.8,sheen=.5),e);sph(ar[1],(.115,.10,.12),skin,e)
        if pose!='peek':
            fz=-.92 if pose!='jump' else -.86;sph((q*.42,-.52,fz),(.19,.27,.12),skin,e,(0,0,q*-.25))
            for k in (-1,0,1):sph((q*.42+k*.085,-.76,fz+.01),(.05,.07,.05),skin,e,seg=16)
    sph(on(0,.155,.035),(.085,.055,.06),pink,e)
    if happy:
        p=on(0,-.02,.0);sph(p,(.155,.06,.125),mouth,e);sph(p+np.array([0,-.035,-.065]),(.095,.04,.05),pink,e)
        for q in (-1,1):sph(p+np.array([q*.032,-.052,.085]),(.031,.018,.045),tooth,e,seg=16)
        hole.append((0,-.02,.17))
    else:
        for q in (-1,1):
            a=np.linspace(0,np.pi,12);P=np.array([on(q*.065+.065*math.cos(t),.055-.055*math.sin(t),.028) for t in a]);V,F=sweep(P,.012,8,up=(0,0,1));k=obj('m',V,F,mouth,True);k.parent=e
    # 목도리
    a=np.linspace(0,2*np.pi,97);zz=-.33;R=math.sqrt(1-zz*zz)
    P=np.array([shape(np.array([[R*math.cos(t),R*math.sin(t),zz]]))[0]*np.array([1.035,1.035,1])+np.array([0,0,.03*math.sin(3*t)]) for t in a]);seg=20
    T=np.gradient(P,axis=0);V=[];
    for i,p in enumerate(P[:-1]):
        nr=np.array([p[0],p[1],0]);nr/=np.linalg.norm(nr)
        for j in range(seg):
            q=2*np.pi*j/seg;V.append(p+nr*math.cos(q)*.115+np.array([0,0,1])*math.sin(q)*.185)
    n=len(P)-1;F=[(i*seg+j,i*seg+(j+1)%seg,((i+1)%n)*seg+(j+1)%seg,((i+1)%n)*seg+j) for i in range(n) for j in range(seg)];k=obj('sc',V,F,SC[sc],True);k.parent=e
    b0=P[0]*0+on(.42,-.33,.10);sph(b0,(.17,.13,.19),SC[sc],e)
    if tail=='down':Q=[b0+np.array(d) for d in ((0,-.03,-.05),(.03,-.09,-.25),(.06,-.05,-.45),(.05,.02,-.62))];Qs=[Q]
    else:Qs=[[b0+np.array(d) for d in ((0,-.03,0),(.35,-.10,.10),(.75,-.02,.02),(1.15,-.12,.22),(1.5,-.02,.20))],[b0+np.array(d) for d in ((0,-.03,-.04),(.3,-.05,-.18),(.65,-.12,-.12),(1.0,-.02,-.30),(1.25,-.08,-.24))]]
    for qi,Q in enumerate(Qs):
        t=np.linspace(0,1,len(Q));Q=np.array(Q);tt_=np.linspace(0,1,90);c=[np.polyfit(t,Q[:,i],min(3,len(Q)-1)) for i in range(3)];P2=np.stack([np.polyval(k_,tt_) for k_ in c],1)
        if tail!='down':P2[:,2]+=.13*np.sin(tt_*7.5+qi*1.7)*tt_**.7;P2[:,1]+=.16*np.sin(tt_*6+1+qi)*tt_
        w=.115+.07*tt_;tw=.55*np.sin(tt_*5+qi*2)*tt_;T=np.gradient(P2,axis=0);T/=np.linalg.norm(T,axis=1)[:,None];U=np.tile([0,1.,0],(90,1));U-=(U*T).sum(1)[:,None]*T;U/=np.linalg.norm(U,axis=1)[:,None];N_=np.cross(T,U);U2=U*np.cos(tw)[:,None]+N_*np.sin(tw)[:,None];N2=np.cross(T,U2);sg=24;an=np.linspace(0,2*np.pi,sg,endpoint=False);ca_=np.sign(np.cos(an))*np.abs(np.cos(an))**.6;sa_=np.sign(np.sin(an))*np.abs(np.sin(an))**.8;V=(P2[:,None]+N2[:,None]*(ca_[None,:,None]*w[:,None,None])+U2[:,None]*(sa_*.05)[None,:,None]).reshape(-1,3);F=[(i*sg+j,i*sg+(j+1)%sg,(i+1)*sg+(j+1)%sg,(i+1)*sg+j) for i in range(89) for j in range(sg)]+[tuple(89*sg+j for j in range(sg))];k=obj('t',V,F,SC[sc],True);k.parent=e
        for u in np.linspace(-.88,.88,9):
            p0=P2[-1]+N2[-1]*u*w[-1];Z=np.array([p0+T[-1]*v*.24+N2[-1]*(u*.05*v+.02*math.sin(u*9)*v)+np.array([0,0,-.05*v*v]) for v in np.linspace(-.05,1,8)]);V,F=sweep(Z,np.linspace(.024,.017,8),10,up=(0,1,.1),cap=True);k=obj('f',V,F,SC[sc],True);k.parent=e
    # 털
    D=rng.normal(size=(nh*2,3));D/=np.linalg.norm(D,axis=1)[:,None];keep=np.abs(D[:,2]+.33)>.12
    for hx_,hz,hr in hole:keep&=~((D[:,1]<0)&(np.hypot((D[:,0]-hx_),(D[:,2]-hz))<hr*.78))
    D=D[keep][:nh];S=shape(D);n=len(D);fl=np.array([0,.55,-.55])+np.c_[D[:,0]*.5,np.zeros(n),np.zeros(n)];fl=fl-(fl*D).sum(1)[:,None]*D;dirn=D*.62+fl*.75+rng.normal(size=(n,3))*.17;dirn/=np.linalg.norm(dirn,axis=1)[:,None];face=ss(-.35,-.8,D[:,1])*ss(-.2,.1,D[:,2]);ln=(.085+.045*rng.random(n))*(1-.5*face);t=np.array([0,.35,.7,1.])
    pts=S[:,None]*.992+dirn[:,None]*(ln[:,None]*t)[...,None]+np.array([0,.0,-1])*(ln[:,None]*t**2*.28)[...,None]
    hc=bpy.data.hair_curves.new('h');hc.add_curves([4]*n);hc.attributes['position'].data.foreach_set('vector',pts.astype(np.float32).ravel())
    ra=hc.attributes.get('radius') or hc.attributes.new('radius','FLOAT','POINT');ra.data.foreach_set('value',np.tile(np.array([.0085,.0075,.005,.0008],np.float32)*(1 if HM>=.9 else 1.5),n));cc=np.clip(colr(D)*(.80+.42*rng.random(n))[:,None],0,1);ca=hc.attributes.new('Col','FLOAT_COLOR','CURVE');ca.data.foreach_set('color',np.c_[cc,np.ones(n)].astype(np.float32).ravel());hc.materials.append(fur);h=bpy.data.objects.new('h',hc);col.objects.link(h);h.parent=e;return e
def tube_at(x,z):i=at(x,z);return PP[i]
ham((.66,-4.25,1.88),1.20,(-.12,-.20,.12),0,'jump',85000,'fly',happy=True)
ham((4.42,-.5,1.47),.30,(0,.10,-.45),1,nh=14000)
p=tube_at(6.6,2.5);ham((p[0],-.5,p[2]-.03),.30,(0,.10,-.40),0,nh=12000,happy=True)
p=tube_at(9.5,3.6);ham((p[0],-.5,p[2]),.30,(0,.15,-.35),1,nh=10000)
p=tube_at(10.95,4.5);ham((p[0],-.5,p[2]-.03),.30,(0,.05,-.3),0,nh=10000)
p=tube_at(12.5,6.3);ham((p[0],-.5,p[2]),.30,(0,-.1,-.3),1,nh=9000,happy=True)
# ---------- 통, 해바라기씨
bw=wood('bin',sat('#f7e3bd'),sat('#e2c48f'),sat('#c39f66'),9);bx0,bx1,by0,by1,bz=-2.75,1.25,-5.55,-3.55,.80;th=.13
def box(x0,x1,y0,y1,z0,z1,m,bv=.04):
    V=[(x,y,z) for z in (z0,z1) for y in (y0,y1) for x in (x0,x1)];o=obj('bx',V,[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)],m,True);b=o.modifiers.new('v','BEVEL');b.width=bv;b.segments=4;o.modifiers.new('n','WEIGHTED_NORMAL');return o
box(bx0,bx1,by0,by0+th,0,bz,bw);box(bx0,bx1,by1-th,by1,0,bz,bw);box(bx0,bx0+th,by0+th,by1-th,0,bz,bw);box(bx1-th,bx1,by0+th,by1-th,0,bz,bw);box(bx0+.05,bx1-.05,by0+.05,by1-.05,0,.42,mat('bed',lin('#e9c88a'),.9))
box(bx0-.03,bx1+.03,by0-.03,by0+.0,.30,.52,SC[0],.02)
ham((-.98,-5.02,.84),.62,(-.05,.05,.12),1,'peek',45000)
seedm=mat('seed',lin('#2a221c'),.45,coat=.3);N=seedm.node_tree.nodes;L=seedm.node_tree.links;b=next(n for n in N if n.type=='BSDF_PRINCIPLED');w=N.new('ShaderNodeTexWave');w.inputs['Scale'].default_value=.62;w.inputs['Distortion'].default_value=.15;tc=N.new('ShaderNodeTexCoord');L.new(tc.outputs['Object'],w.inputs[0]);r=N.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.60;r.color_ramp.elements[0].color=lin('#2a221c');r.color_ramp.elements[1].position=.74;r.color_ramp.elements[1].color=lin('#f3e6cf');L.new(w.outputs[1],r.inputs[0]);L.new(r.outputs[0],b.inputs['Base Color'])
def seed(loc,s,rot):
    o=sph(loc,(s*.52,s*.26,s),seedm,None,rot,24)
    for v in o.data.vertices:
        z=v.co.z;k=(1-.38*max(z,0)-.0)*(1 if z<0 else 1);v.co.x*=k;v.co.y*=k
for i in range(34):
    x=rng.uniform(1.2,8.5);y=rng.uniform(-6.2,-1.1)
    if bx0-.2<x<bx1+.2 and y>by0-.25:continue
    seed((x,y,.05),rng.uniform(.10,.15),(1.45,rng.uniform(-.3,.3),rng.uniform(0,6.28)))
for p,s,r_ in [((-1.0,-5.0,2.75),.17,(.5,.9,.3)),((2.15,-5.3,1.55),.20,(.9,-.6,1.)),((1.95,-4.4,3.05),.15,(.2,.5,2)),((2.9,-4.6,2.35),.14,(1.2,.3,.6)),((-1.05,-5.2,1.86),.12,(.3,1.3,.2)),((3.3,-5.2,1.0),.15,(1.,.2,1.4))]:seed(p,s,r_)
# ---------- 제목
fnt=bpy.data.fonts.load(''+__file__.rsplit('/',1)[0]+'/Jua.ttf');iv=mat('title',lin('#fff1cf'),.32,coat=.5,sss=.08);br=mat('tb',lin('#e0702f'),.42,coat=.4);dk=mat('td',lin('#3a1e14'),.6)
TE=bpy.data.objects.new('T',None);col.objects.link(TE);TE.scale=(.97,)*3;TE.location=(-3.02,-1.0,4.36);TE.rotation_euler=(0,0,.07)
import cv2
from PIL import Image,ImageDraw,ImageFont
def layer(txt,dil,m,yy,ex,bv,px=420,size=2.24):
    f=ImageFont.truetype(''+__file__.rsplit('/',1)[0]+'/Jua.ttf',px);W=int(f.getlength(txt))+400;im=Image.new('L',(W,px*2),0);ImageDraw.Draw(im).text((200,200),txt,fill=255,font=f);k=np.array(im);u=size/px;d=int(dil/u)
    if d>0:
        k=cv2.dilate(k,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*d+1,2*d+1)));q=int(.05/u);k=cv2.morphologyEx(k,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*q+1,2*q+1)))
    cs,_=cv2.findContours((k>127).astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE);c=bpy.data.curves.new('t','CURVE');c.dimensions='2D';c.fill_mode='BOTH';c.extrude=ex;c.bevel_depth=bv;c.bevel_resolution=5;c.materials.append(m)
    for p in cs:
        p=p[:,0].astype(float)
        if len(p)<40:continue
        n=len(p);fr=np.fft.fftfreq(n);g=np.exp(-2*(np.pi*fr*4.5)**2);p=np.stack([np.fft.ifft(np.fft.fft(p[:,i])*g).real for i in (0,1)],1);p=p[::5];sp=c.splines.new('POLY');sp.points.add(len(p)-1);sp.points.foreach_set('co',np.c_[(p[:,0]-200)*u,-(p[:,1]-200)*u,np.zeros(len(p)),np.ones(len(p))].ravel());sp.use_cyclic_u=True
    o=bpy.data.objects.new('t',c);col.objects.link(o);o.parent=TE;return o
for tx,x,z in (('Hamster',0,3.10),('Runtime',.04,1.42)):
    for m,dil,yy,ex,bv in ((iv,-0,-.24,.08,.045),(br,.115,.03,.09,.05),(dk,.21,.27,.05,.03)):
        o=layer(tx,dil,m,yy,ex,bv);o.location=(x,yy,z);o.rotation_euler=(np.pi/2,0,0)
# ---------- 판(점 격자)과 바닥
wm=mat('wall',lin('#2a3350'),.7);N=wm.node_tree.nodes;L=wm.node_tree.links;b=next(n for n in N if n.type=='BSDF_PRINCIPLED');g=N.new('ShaderNodeNewGeometry');sx=N.new('ShaderNodeSeparateXYZ');L.new(g.outputs['Position'],sx.inputs[0])
def M(op,a,bv=None):
    n=N.new('ShaderNodeMath');n.operation=op
    for i,v in enumerate((a,bv)):
        if v is None:continue
        if isinstance(v,(int,float)):n.inputs[i].default_value=v
        else:L.new(v,n.inputs[i])
    return n.outputs[0]
fx=M('SUBTRACT',M('FRACT',M('ADD',sx.outputs[0],100.5)),.5);fz=M('SUBTRACT',M('FRACT',M('ADD',sx.outputs[2],100.5)),.5);dd=M('SQRT',M('ADD',M('MULTIPLY',fx,fx),M('MULTIPLY',fz,fz)));k=M('LESS_THAN',dd,.062);mx=N.new('ShaderNodeMixRGB');L.new(k,mx.inputs[0]);mx.inputs[1].default_value=lin('#33426e');mx.inputs[2].default_value=lin('#10142a');L.new(mx.outputs[0],b.inputs['Base Color'])
obj('wall',[(-40,.62,-1),(60,.62,-1),(60,.62,30),(-40,.62,30)],[(0,1,2,3)],wm);obj('floor',[(-40,-30,0),(60,-30,0),(60,.62,0),(-40,.62,0)],[(0,1,2,3)],wood('fl','#6d5a86','#574874','#43375d',21))
# ---------- 빛과 카메라
def area(loc,to,size,pw,colr_):
    l=bpy.data.lights.new('a','AREA');l.shape='DISK';l.size=size;l.energy=pw;l.color=colr_;o=bpy.data.objects.new('a',l);col.objects.link(o);o.location=loc;o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler();o.visible_glossy=size<3.5;return o
area((-5.5,-8.5,9.5),(1.5,-.5,2),3.2,1500,(1,.86,.68));area((13,-7,8),(8,0,2.5),4,900,(.72,.84,1));area((-8,-2.4,4.5),(-.5,-4,2),2.5,300,(1,.62,.42));area((4,-13.5,5.5),(6,0,2.5),7,520,(.95,.95,1));area((-6.5,-9.5,8),(-.5,-4,2),2.6,760,(1,.86,.70));area((5.5,-3.0,6.8),(.3,-4.2,2.2),1.6,420,(.60,.80,1))
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.16,.21,.36,1);w.node_tree.nodes['Background'].inputs[1].default_value=.55
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);col.objects.link(co);sc.camera=co;co.location=(2.35,-12.3,3.05);to=Vector((4.05,0,3.30));co.rotation_euler=(to-co.location).to_track_quat('-Z','Y').to_euler();cam.lens=25.0;cam.dof.use_dof=True;cam.dof.focus_distance=8.6;cam.dof.aperture_fstop=2.6
sc.render.engine='CYCLES';cy=sc.cycles;cy.device='CPU';cy.samples=SPP;cy.use_adaptive_sampling=True;cy.adaptive_threshold=.012;cy.use_denoising=True;cy.denoiser='OPENIMAGEDENOISE';cy.max_bounces=8;cy.transparent_max_bounces=24;cy.diffuse_bounces=3;cy.glossy_bounces=3;cy.caustics_reflective=False;cy.caustics_refractive=False;cy.sample_clamp_indirect=6
sc.render.resolution_x=RW;sc.render.resolution_y=RW*9//16;sc.view_settings.view_transform='AgX'
try:sc.view_settings.look='AgX - Medium High Contrast'
except Exception as x:print(x)
sc.view_settings.exposure=.48;sc.render.image_settings.file_format='PNG';sc.render.filepath=OUT;sc.render.threads_mode='FIXED';sc.render.threads=4
bpy.ops.render.render(write_still=True)
