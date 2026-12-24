exec(open(__file__.rsplit('/',1)[0]+'/kit.py',encoding='utf8').read())
YB=.62
def block(cells,wm,bv=.085,dep=(-.5,.5),name='p'):
    S=set(cells);bm=bmesh.new();vs={}
    def gv(*k):
        if k not in vs:vs[k]=bm.verts.new(k)
        return vs[k]
    y0,y1=dep;q=lambda *p:bm.faces.new([gv(*t) for t in p])
    for x,z in cells:
        q((x,y0,z),(x+1,y0,z),(x+1,y0,z+1),(x,y0,z+1));q((x,y1,z+1),(x+1,y1,z+1),(x+1,y1,z),(x,y1,z))
        if (x-1,z) not in S:q((x,y1,z),(x,y0,z),(x,y0,z+1),(x,y1,z+1))
        if (x+1,z) not in S:q((x+1,y0,z),(x+1,y1,z),(x+1,y1,z+1),(x+1,y0,z+1))
        if (x,z-1) not in S:q((x,y1,z),(x+1,y1,z),(x+1,y0,z),(x,y0,z))
        if (x,z+1) not in S:q((x,y0,z+1),(x+1,y0,z+1),(x+1,y1,z+1),(x,y1,z+1))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bmesh.ops.dissolve_limit(bm,angle_limit=.01,verts=bm.verts,edges=bm.edges);me=bpy.data.meshes.new(name);bm.to_mesh(me);bm.free();o=bpy.data.objects.new(name,me);col.objects.link(o)
    cx=sum(x for x,_ in cells)/len(cells)+.5;cz=sum(z for _,z in cells)/len(cells)+.5
    for v in me.vertices:v.co.x=cx+(v.co.x-cx);  
    me.materials.append(wm);b=o.modifiers.new('v','BEVEL');b.width=bv;b.segments=5;b.limit_method='ANGLE';b.angle_limit=.9;me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));o.modifiers.new('n','WEIGHTED_NORMAL');return o
def rnd(c):
    P=[];c=[np.array(p,float) for p in c]
    for i,p in enumerate(c):
        if i in (0,len(c)-1):P.append(p);continue
        a=c[i-1]-p;b=c[i+1]-p;a/=np.linalg.norm(a);b/=np.linalg.norm(b)
        if abs(a@b)>.9:P.append(p)
        else:
            ce=p+(a+b)*.5
            for t in np.linspace(0,np.pi/2,12):P.append(ce-b*.5*np.cos(t)-a*.5*np.sin(t))
    P=np.array(P);d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))];n=max(8,int(d[-1]*22));s=np.linspace(0,d[-1],n);return np.stack([np.interp(s,d,P[:,0]),np.full(n,-.5),np.interp(s,d,P[:,1])],1)
def tube(c,blocks,ends=(1,1)):
    P=rnd(c);P2=P.copy();P2[0]+=(P[0]-P[1])*2;P2[-1]+=(P[-1]-P[-2])*2;V,F=sweep(P2,.375,40,cap=True);cu=obj('cut',V,F);cu.hide_render=True;bm=bmesh.new();bm.from_mesh(cu.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(cu.data);bm.free()
    for o in blocks:
        m=o.modifiers.new('b','BOOLEAN');m.object=cu;m.operation='DIFFERENCE';m.solver='EXACT'
        bpy.context.view_layer.objects.active=o;o.modifiers.move(len(o.modifiers)-1,0)
    V,F=sweep(P,.35,44);obj('tube',V,F,gm,True)
    for k,i in ((0,2),(1,len(P)-3)):
        if ends[k]:ringat(P[i],P[i+1]-P[i-1],ring if ends[k]==1 else orange)
def ringat(p,t,m,r0=.375):
    t=np.array(t,float);t/=np.linalg.norm(t);Q=np.array([p+t*u for u in np.linspace(-.08,.08,7)]);r=r0+.045*np.sqrt(np.clip(1-np.linspace(-1,1,7)**4,0,1));V,F=sweep(Q,r,48);V2,F2=sweep(Q,r0-.03,48);V=np.r_[V,V2];n=7*48;F=F+[tuple(k+n for k in f)[::-1] for f in F2]+[(j,(j+1)%48,n+(j+1)%48,n+j)[::-1] for j in range(48)]+[(6*48+j,6*48+(j+1)%48,n+6*48+(j+1)%48,n+6*48+j) for j in range(48)];obj('ring',V,F,m,True)
orange=mat('or',lin('#ff7a2e'),.3,coat=.5,emit=.25)
C={'I':('#7cc3e0','#58a3c6','#3f82a3'),'O':('#ecca78','#d9ac4c','#b3872f'),'T':('#b9a3e0','#9580c8','#7360a3'),'S':('#94cf9c','#6db17a','#4f8f5c'),'Z':('#e79a90','#d2766b','#a9544b'),'L':('#eab07a','#d98f51','#b06f37'),'J':('#93a6dc','#6f85c6','#5265a2')}
_n=[0]
def B(k,cells,**kw):
    _n[0]+=1;w=max(x for x,_ in cells)-min(x for x,_ in cells)>=max(z for _,z in cells)-min(z for _,z in cells);return block(cells,wood('w%d'%_n[0],*C[k],_n[0]+2,0 if w else 2),**kw)
def FX(cells):
    _n[0]+=1;return block(cells,wood('f%d'%_n[0],'#f6ead6','#e3cfae','#c7ae86',_n[0]+31))
# ---- 판
b1=B('L',[(0,5),(0,4),(0,3),(1,3)]);b2=B('I',[(2,3),(3,3),(4,3),(5,3)]);tube([(.5,6),(.5,3.5),(2,3.5)],[b1]);tube([(2,3.5),(6,3.5)],[b2],(0,2))
B('O',[(0,0),(1,0),(0,1),(1,1)]);B('T',[(2,0),(3,0),(4,0),(3,1)]);B('J',[(0,2),(1,2),(2,2),(2,1)]);B('Z',[(3,2),(4,2),(4,1),(5,1)]);B('L',[(5,0),(6,0),(7,0),(7,1)])
FX([(5,5),(6,5),(7,5)]);b3=B('J',[(7,7),(7,6),(6,6),(5,6)]);tube([(7.5,8),(7.5,6.5),(5,6.5)],[b3],(1,0))
FX([(2,5),(3,5)])
t=np.pi/10
gear(1.5,2.5,brass,0,y=-.62);gear(2.5,2.5,brass,t,y=-.62);gear(3.5,2.5,motor,0,hub=brass,y=-.62);gear(2.5,1.5,brass,0,y=-.62)
o=sph((3.5,-.52,3.5-.33),(.28,.2,.05),green)
# 굴(포털)
def portal(x,z,c,t=(1,0,0)):
    m=mat('po',lin(c),.25,coat=.6,emit=1.1);ringat(np.array([x,-.5,z]),t,m,.40);d=mat('pd',lin(c,.25),.4,emit=.8);sph((x,-.5,z),(.05,.35,.35),d)
portal(5.06,6.5,'#b45cff')
# 트램폴린
tr=mat('tr',lin('#ff5f8f'),.35,coat=.5);leg=mat('leg',lin('#f4f1ff'),.3,coat=.4)
Q=np.array([[6.5+.40*math.cos(a),-.45+.34*math.sin(a),1.30] for a in np.linspace(0,2*np.pi,49)]);V,F=sweep(Q,.075,14,up=(0,0,1));obj('t',V,F,tr,True);sph((6.5,-.45,1.29),(.37,.31,.035),mat('net',lin('#3a2a63'),.6))
for q in (-1,1):
    for r_ in (0,1):
        z=[1.02+.06*k for k in range(5)];P=np.array([[6.5+q*.27+.07*math.cos(k*1.3),-.62+r_*.3+.07*math.sin(k*1.3),1.0+.25*k/24] for k in range(25)]);V,F=sweep(P,.022,8,up=(.3,.2,1));obj('sp',V,F,leg,True)
# 고양이
def cat(x,z):
    cb,cd=np.array(lin('#8f97b8')[:3]),np.array(lin('#5b6285')[:3]);cw=np.array(lin('#f3f1fb')[:3]);m=mat('cat',rough=.8,sheen=.5,attr='Col')
    def fb(loc,s,n,fn):
        bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=4,radius=1);D=np.array([v.co for v in bm.verts]);me=bpy.data.meshes.new('c');bm.to_mesh(me);bm.free();me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));at_=me.color_attributes.new('Col','FLOAT_COLOR','POINT');at_.data.foreach_set('color',np.c_[fn(D),np.ones(len(D))].astype(np.float32).ravel());me.materials.append(m);o=bpy.data.objects.new('c',me);col.objects.link(o);o.location=loc;o.scale=s
        D=rng.normal(size=(n,3));D/=np.linalg.norm(D,axis=1)[:,None];S=D*np.array(s)+np.array(loc);dr=D*.5+rng.normal(size=(n,3))*.16+np.array([0,.1,-.5]);dr/=np.linalg.norm(dr,axis=1)[:,None];tt_=np.array([0,.35,.7,1.]);ln=.05+.03*rng.random(n);pts=S[:,None]+dr[:,None]*(ln[:,None]*tt_)[...,None];hc=bpy.data.hair_curves.new('h');hc.add_curves([4]*n);hc.attributes['position'].data.foreach_set('vector',pts.astype(np.float32).ravel());ra=hc.attributes.get('radius') or hc.attributes.new('radius','FLOAT','POINT');ra.data.foreach_set('value',np.tile(np.array([.007,.006,.004,.0008],np.float32),n));ca=hc.attributes.new('Col','FLOAT_COLOR','CURVE');ca.data.foreach_set('color',np.c_[np.clip(fn(D)*(.8+.4*rng.random(n))[:,None],0,1),np.ones(n)].astype(np.float32).ravel());hc.materials.append(m);h=bpy.data.objects.new('h',hc);col.objects.link(h)
    def cf(D):
        st=(np.sin(D[:,0]*11+D[:,2]*3)>.45)*(D[:,2]>.15);w=ss(-.05,-.45,D[:,2])*ss(.1,-.5,D[:,1]);c=cb+(cd-cb)*st[:,None];return c+(cw-c)*w[:,None]
    fb((x+.15,-.38,z+.42),(.78,.42,.42),9000,cf);fb((x-.35,-.62,z+.86),(.46,.38,.40),9000,cf)
    em=mat('ce',lin('#ffe24a'),.15,coat=1,emit=.6)
    for q in (-1,1):
        V=[(x-.35+q*.40,-.62,z+1.0),(x-.35+q*.12,-.62,z+1.20),(x-.35+q*.38,-.60,z+1.46),(x-.35+q*.26,-.50,z+1.08)];o=obj('ear',V,[(0,1,2),(0,2,3),(1,3,2),(0,3,1)],mat('ca',lin('#7a82a6'),.8,sheen=.4));b=o.modifiers.new('b','BEVEL');b.width=.03;b.segments=3
        sph((x-.35+q*.17,-.965,z+.92),(.105,.05,.095),em);sph((x-.35+q*.17+.025,-1.01,z+.92),(.026,.02,.075),black);sph((x-.35+q*.07,-1.0,z+.75),(.085,.05,.06),mat('mz',lin('#ffffff'),.7))
    sph((x-.35,-1.04,z+.795),(.045,.03,.03),pink);P=np.array([[x+.80+.32*math.sin(k*.22),-.45,z+.30+.055*k] for k in range(17)]);V,F=sweep(P,np.linspace(.12,.07,17),16,up=(0,1,0),cap=True);obj('tail',V,F,mat('ta',lin('#7a82a6'),.8,sheen=.5),True)
cat(3.0,6.0)
# 햄스터
ham((4.6,-.56,3.47),.31,(0,.10,-.35),0,nh=16000,happy=True);ham((.5,-.56,4.7),.31,(0,-.05,.1),1,nh=16000);ham((6.4,-.56,6.47),.31,(0,-.1,.35),1,nh=16000);ham((6.5,-.8,2.35),.40,(-.1,.2,.05),0,'jump',22000,happy=True)
# 씨앗
def gs(x,z,s=.34):
    k=mat('halo',lin('#ffd84a'),.3,emit=1.4);Q=np.array([[x+.36*math.cos(a),-.35,z+.36*math.sin(a)] for a in np.linspace(0,2*np.pi,41)]);V,F=sweep(Q,.028,10,up=(0,1,0));obj('hl',V,F,k,True);o=sph((x,-.6,z),(s*.56,s*.3,s),mat('gold',lin('#ffbf1f'),.25,.5,coat=.8),None,(0,.35,0),32)
    for v in o.data.vertices:
        q_=v.co.z;v.co.x*=1-.45*max(q_,0)
    sph((x-.05,-.70,z),(s*.07,.02,s*.6),mat('g2',lin('#fff3c0'),.3),None,(0,.35,0),12)
gs(.5,7.5);gs(6.5,4.5);gs(4.5,8.35)
# 들고 있는 블록과 떨어질 자리
b4=B('T',[(2,8),(3,8),(4,8),(3,9)])
for ob in (b4,):ob.location=(-.0,-.55,.55)
gh=bpy.data.materials.new('gh');gh.use_nodes=True;n_=gh.node_tree;n_.nodes.clear();ou=n_.nodes.new('ShaderNodeOutputMaterial');mx=n_.nodes.new('ShaderNodeMixShader');mx.inputs[0].default_value=.30;tb=n_.nodes.new('ShaderNodeBsdfTransparent');em=n_.nodes.new('ShaderNodeEmission');em.inputs[0].default_value=lin('#e6d8ff');em.inputs[1].default_value=1.;n_.links.new(tb.outputs[0],mx.inputs[1]);n_.links.new(em.outputs[0],mx.inputs[2]);n_.links.new(mx.outputs[0],ou.inputs[0])
# ---- 집 네 채
hw=wood('hw','#ffe9c4','#eccd97','#caa266',50)
def house(i,roof,n):
    x=i*2;b=block([(0,0)],hw,bv=.05);b.scale=(1.86,1.0,1.42);b.location=(x+.07,0,-1.98)
    a=np.linspace(0,np.pi,24);P=[(x+1+.58*math.cos(t),-.505,-1.42+.50*math.sin(t)) for t in a]+[(x+.42,-.505,-1.90),(x+1.58,-.505,-1.90)];obj('dr',P,[tuple(range(len(P)))],mat('dk',lin('#3a2338'),.8))
    m=mat('rf',lin(roof),.35,coat=.5);V=[(x-.0,-.72,-.62),(x+2,-.72,-.62),(x+2,.5,-.62),(x,.5,-.62),(x+.28,-.72,-.12),(x+1.72,-.72,-.12),(x+1.72,.5,-.12),(x+.28,.5,-.12)];o=obj('rf',V,[(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7),(0,3,2,1)],m,True);b=o.modifiers.new('b','BEVEL');b.width=.07;b.segments=4;o.modifiers.new('n','WEIGHTED_NORMAL')
house(0,'#8d94ad',0);house(1,'#ff5a4f',1);house(2,'#8d94ad',0);house(3,'#3f8bff',2)
ham((3.0,-.62,-1.52),.40,(0,0,.1),0,nh=16000,happy=True);ham((6.72,-.62,-1.56),.34,(0,0,.1),1,nh=14000,happy=True)
# ---- 틀·벽·선반
fr=wood('fr','#fff0d2','#f0d3a0','#d2ab6f',77);fr2=wood('fr2','#fff0d2','#f0d3a0','#d2ab6f',78,2)
def box(x0,x1,y0,y1,z0,z1,m,bv=.10):
    V=[(x,y,z) for z in (z0,z1) for y in (y0,y1) for x in (x0,x1)];o=obj('bx',V,[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)],m,True);b=o.modifiers.new('v','BEVEL');b.width=bv;b.segments=5;o.modifiers.new('n','WEIGHTED_NORMAL');return o
box(-.62,-.04,-.95,.7,-2.55,10.95,fr2);box(8.04,8.62,-.95,.7,-2.55,10.95,fr2);box(-.62,8.62,-1.0,.7,-2.62,-2.04,fr);box(-.62,8.62,-.42,.7,-.10,-.01,fr,.03)
def panel(x0,x1,z0,z1,c):box(x0,x1,.35,.62,z0,z1,mat('pn',lin(c),.6),.16)
panel(-7.9,-1.1,-2.5,10.7,'#525f80');panel(9.1,15.9,-2.5,10.7,'#525f80')
def mini(k,cells,x,z,s,tb=None):
    o=B(k,cells);o.scale=(s,)*3;w=max(a for a,_ in cells)+1;o.location=(x-w*s/2,-.3,z)
    if tb:
        P=rnd(tb);V,F=sweep(P,.33,30);t_=obj('mt',V,F,mat('mtc',(.78,.92,1,1),.08,coat=1.),True);t_.scale=(s,s*.8,s);t_.location=(x-w*s/2,-.36,z)
S_=.62
TR=[('I',[(0,0),(1,0),(2,0),(3,0)],[(0,.5),(4,.5)]),('L',[(0,0),(1,0),(0,1),(0,2)],[(.5,3),(.5,.5),(2,.5)]),('J',[(0,0),(1,0),(1,1),(1,2)],[(1.5,3),(1.5,.5),(0,.5)]),('S',[(0,0),(1,0),(1,1),(2,1)],[(0,.5),(1.5,.5),(1.5,1.5),(3,1.5)]),('Z',[(1,0),(2,0),(0,1),(1,1)],[(0,1.5),(1.5,1.5),(1.5,.5),(3,.5)]),('T',[(0,1),(1,1),(2,1),(1,0)],[(0,1.5),(1.5,1.5),(1.5,0)]),('O',[(0,0),(1,0),(0,1),(1,1)],None)]
pos=[(11.0,8.35),(14.0,7.65),(10.6,5.6),(13.75,5.6),(10.9,3.75),(13.95,3.75)]
for (k,c_,tb),(x,z) in zip(TR[:6],pos):mini(k,c_,x,z,S_,tb)
# 부품 칸
gear(10.35,1.35,brass,0,r=.5,y=-.3);gear(11.75,1.35,motor,0,r=.5,hub=brass,y=-.3);portal(13.15,1.35,'#b45cff',(.75,-.66,0));sph((14.55,-.3,1.25),(.42,.32,.10),green)
Q=np.array([[10.35+.44*math.cos(a),-.3+.34*math.sin(a),.02] for a in np.linspace(0,2*np.pi,41)]);V,F=sweep(Q,.085,14,up=(0,0,1));obj('t',V,F,tr,True);sph((10.35,-.3,.0),(.40,.30,.04),mat('net2',lin('#3a2a63'),.6))
# 왼쪽: 큰 햄스터
ham((-4.5,-1.4,-.35),1.55,(-.05,0,.22),0,'jump',60000,happy=True)
wm=mat('wall',lin('#2a3350'),.75);N=wm.node_tree.nodes;L=wm.node_tree.links;b=next(n for n in N if n.type=='BSDF_PRINCIPLED');g=N.new('ShaderNodeNewGeometry');sx=N.new('ShaderNodeSeparateXYZ');L.new(g.outputs['Position'],sx.inputs[0])
def M(op,a,bv=None):
    n=N.new('ShaderNodeMath');n.operation=op
    for i,v in enumerate((a,bv)):
        if v is None:continue
        if isinstance(v,(int,float)):n.inputs[i].default_value=v
        else:L.new(v,n.inputs[i])
    return n.outputs[0]
fx=M('SUBTRACT',M('FRACT',M('ADD',sx.outputs[0],100.)),.5);fz=M('SUBTRACT',M('FRACT',M('ADD',sx.outputs[2],100.)),.5);dd=M('SQRT',M('ADD',M('MULTIPLY',fx,fx),M('MULTIPLY',fz,fz)));k=M('LESS_THAN',dd,.055);mx=N.new('ShaderNodeMixRGB');L.new(k,mx.inputs[0]);mx.inputs[1].default_value=lin('#43506f');mx.inputs[2].default_value=lin('#2a3450');L.new(mx.outputs[0],b.inputs['Base Color'])
obj('wall',[(-40,YB,-20),(60,YB,-20),(60,YB,30),(-40,YB,30)],[(0,1,2,3)],wm)
def area(loc,to,size,pw,c_,g=True):
    l=bpy.data.lights.new('a','AREA');l.shape='DISK';l.size=size;l.energy=pw;l.color=c_;o=bpy.data.objects.new('a',l);col.objects.link(o);o.location=loc;o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler();o.visible_glossy=g
area((-6,-13,17),(4,0,4),4,4200,(1,.90,.76));area((18,-12,8),(4,0,4),6,1500,(.78,.86,1),False);area((4,-16,-3),(4,0,4),8,900,(.95,.92,1),False)
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.42,.66,1);w.node_tree.nodes['Background'].inputs[1].default_value=.55
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);col.objects.link(co);sc.camera=co;cam.type='ORTHO';cam.ortho_scale=14.4*16/9;co.location=(4,-30,4.2);co.rotation_euler=(np.pi/2,0,0)
sc.render.engine='CYCLES';cy=sc.cycles;cy.device='CPU';cy.samples=SPP;cy.use_adaptive_sampling=True;cy.adaptive_threshold=.02;cy.use_denoising=True;cy.denoiser='OPENIMAGEDENOISE';cy.max_bounces=7;cy.transparent_max_bounces=20;cy.diffuse_bounces=2;cy.glossy_bounces=2;cy.caustics_reflective=False;cy.caustics_refractive=False;cy.sample_clamp_indirect=5
sc.render.resolution_x=RW;sc.render.resolution_y=RW*9//16;sc.view_settings.view_transform='AgX'
try:sc.view_settings.look='AgX - Medium High Contrast'
except Exception as x:print(x)
sc.view_settings.exposure=.18;sc.render.image_settings.file_format='PNG';sc.render.filepath=OUT;sc.render.threads_mode='FIXED';sc.render.threads=4
bpy.ops.render.render(write_still=True)
