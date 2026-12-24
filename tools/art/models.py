"""아틀라스 그림의 모형. kit.py 다음에 같은 이름공간에서 실행된다 (render.py 참고).
좌표: 앵커 = 원점, x 오른쪽, z 위쪽, 카메라는 -y 에서 본다. 1 단위 = 한 칸 = 128px."""
# ---------- 색 (mock.py 와 같은 값)
C={'I':('#7cc3e0','#58a3c6','#3f82a3'),'O':('#ecca78','#d9ac4c','#b3872f'),'T':('#b9a3e0','#9580c8','#7360a3'),'S':('#94cf9c','#6db17a','#4f8f5c'),'Z':('#e79a90','#d2766b','#a9544b'),'L':('#eab07a','#d98f51','#b06f37'),'J':('#93a6dc','#6f85c6','#5265a2')}
LET='IOTSZLJ'
SPAWN={'I':(4,[(0,1),(1,1),(2,1),(3,1)]),'O':(2,[(0,0),(1,0),(0,1),(1,1)]),'T':(3,[(1,0),(0,1),(1,1),(2,1)]),'S':(3,[(1,0),(2,0),(0,1),(1,1)]),'Z':(3,[(0,0),(1,0),(1,1),(2,1)]),'J':(3,[(0,0),(0,1),(1,1),(2,1)]),'L':(3,[(2,0),(0,1),(1,1),(2,1)])}
def cells(l,r):
    """src/core/srs.ts 의 states[r] 을 왼쪽 위로 붙인 칸 (y 아래로 증가)"""
    n,c=SPAWN[l]
    for _ in range(r):c=[(n-1-y,x) for x,y in c]
    mx=min(x for x,_ in c);my=min(y for _,y in c);return sorted((x-mx,y-my) for x,y in c)
def mixc(a,b,t):
    a,b=[np.array([int(h[i:i+2],16) for i in (1,3,5)],float) for h in (a,b)];return '#%02x%02x%02x'%tuple(int(v) for v in a+(b-a)*t)
def empty(loc=(0,0,0),s=1.,rot=(0,0,0),par=None):
    e=bpy.data.objects.new('e',None);col.objects.link(e);e.location=loc;e.scale=(s,)*3;e.rotation_euler=rot;e.parent=par;return e
def P(o,e):o.parent=e;return o
def bev(o,w,seg=4,ang=None):
    b=o.modifiers.new('v','BEVEL');b.width=w;b.segments=seg
    if ang:b.limit_method='ANGLE';b.angle_limit=ang
    o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons));o.modifiers.new('n','WEIGHTED_NORMAL');return o
def box(x0,x1,y0,y1,z0,z1,m,bv=.05,par=None):
    V=[(x,y,z) for z in (z0,z1) for y in (y0,y1) for x in (x0,x1)];o=bev(obj('bx',V,[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)],m),bv,5);o.parent=par;return o
def lathe(prof,m,par=None,loc=(0,0,0),rot=(0,0,0),seg=56,sc_=(1,1,1),fn=None):
    """(반지름, 높이) 윤곽을 z 축으로 돌린다"""
    a=np.linspace(0,2*np.pi,seg,endpoint=False);V=[]
    for r,z in prof:
        for t in a:
            q=(r*math.cos(t),r*math.sin(t),z);V.append(fn(q,t) if fn else q)
    n=len(prof);F=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(n-1) for j in range(seg)]
    o=obj('la',V,F,m,True);o.location=loc;o.rotation_euler=rot;o.scale=sc_;o.parent=par;return o
def curve(Q,n=40):
    Q=np.array(Q,float);t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(Q,axis=0),axis=1))];u=np.linspace(0,t[-1],n);d=min(3,len(Q)-1);return np.stack([np.polyval(np.polyfit(t,Q[:,i],d),u) for i in range(3)],1)
def pipe(Q,r,m,par=None,seg=14,up=(0,1,.01),n=None,**k):
    Q=curve(Q,n) if n else np.array(Q,float);V,F=sweep(Q,r,seg,up=up,cap=True,**k);o=obj('pi',V,F,m,True);o.parent=par;return o
def loop(R,y,r,m,par=None,cx=0,cz=0,ry=None,seg=12,n=64):
    a=np.linspace(0,2*np.pi,n+1);Q=np.stack([cx+R*np.cos(a),np.full(n+1,float(y)),cz+R*np.sin(a)],1);V,F=sweep(Q,r,seg,up=(0,1,0),ry=ry);o=obj('lp',V,F,m,True);o.parent=par;return o
def capsule(a,b,ra,rb,m,par=None):
    a,b=np.array(a,float),np.array(b,float);u=(b-a)/max(1e-6,np.linalg.norm(b-a));t=np.linspace(0,1,7);h=np.linspace(0,np.pi/2,7)
    pts=[a-u*ra*math.cos(q) for q in h[:-1]]+[a+(b-a)*k for k in t]+[b+u*rb*math.sin(q) for q in h[1:]];rs=[max(.002,ra*math.sin(q)) for q in h[:-1]]+[ra+(rb-ra)*k for k in t]+[max(.002,rb*math.cos(q)) for q in h[1:]]
    up=(0,0,1) if abs(u[2])<.8 else (0,1,0);pts=np.array(pts)
    V,F=sweep(pts,np.array(rs),20,up=up);o=obj('cp',V,F,m,True);o.parent=par;return o
_mc={}
def M_(name,h,rough=.5,**k):
    """같은 재질은 한 번만 만든다"""
    if name not in _mc:_mc[name]=mat(name,lin(h),rough,**k)
    return _mc[name]
def hair(Pt,Dr,ln,rad,cols,m,par=None,grav=.28):
    """털: 시작점, 방향(단위), 길이, 굵기, 색"""
    n=len(Pt);t=np.array([0,.35,.7,1.]);pts=Pt[:,None]+Dr[:,None]*(ln[:,None]*t)[...,None]+np.array([0,.0,-1])*(ln[:,None]*t**2*grav)[...,None]
    hc=bpy.data.hair_curves.new('h');hc.add_curves([4]*n);hc.attributes['position'].data.foreach_set('vector',pts.astype(np.float32).ravel())
    ra=hc.attributes.get('radius') or hc.attributes.new('radius','FLOAT','POINT');ra.data.foreach_set('value',np.tile(np.array([1.,.88,.6,.1],np.float32)*rad,n))
    ca=hc.attributes.new('Col','FLOAT_COLOR','CURVE');ca.data.foreach_set('color',np.c_[np.clip(cols,0,1),np.ones(n)].astype(np.float32).ravel());hc.materials.append(m);h=bpy.data.objects.new('h',hc);col.objects.link(h);h.parent=par;return h
def unit(v):return v/np.linalg.norm(v,axis=1)[:,None]
# ---------- 블록
def woodf(name,li,da,gr,seed,axis=0):
    """kit 의 wood 보다 결이 가늘고 고르며 밝기 차가 절반. 48px 로 줄여도 얼룩이 안 남는다"""
    m=mat(name,rough=.42,coat=.25);N,L,b=nodes(m);t=lambda c:c if axis==0 else c[::-1];f,_=noise(N,L,1.6,4,.35,t((.22,1.2,5.2)),seed);g,_=noise(N,L,9.,4,.2,t((.10,1.,3.2)),seed+5);k=N.new('ShaderNodeMath');k.operation='MULTIPLY_ADD';L.new(f,k.inputs[0]);k.inputs[1].default_value=.6;h=N.new('ShaderNodeMath');h.operation='MULTIPLY';L.new(g,h.inputs[0]);h.inputs[1].default_value=.4;L.new(h.outputs[0],k.inputs[2])
    L.new(ramp(N,L,k.outputs[0],[(.36,lin(mixc(da,gr,.06))),(.47,lin(mixc(da,li,.45))),(.60,lin(mixc(da,li,.76)))]),b.inputs['Base Color']);bumpn(N,L,b,[(g,.22,.02)]);return m
def block(cs,wm,bv=.085,dep=(-.5,.5)):
    """칸 목록(y 아래로)을 한 덩어리로. mock.py 의 block 과 같은 모양"""
    cs=[(x,-y-1) for x,y in cs];S=set(cs);bm=bmesh.new();vs={};y0,y1=dep
    def gv(*k):
        if k not in vs:vs[k]=bm.verts.new(k)
        return vs[k]
    q=lambda *p:bm.faces.new([gv(*t) for t in p])
    for x,z in cs:
        q((x,y0,z),(x+1,y0,z),(x+1,y0,z+1),(x,y0,z+1));q((x,y1,z+1),(x+1,y1,z+1),(x+1,y1,z),(x,y1,z))
        if (x-1,z) not in S:q((x,y1,z),(x,y0,z),(x,y0,z+1),(x,y1,z+1))
        if (x+1,z) not in S:q((x+1,y0,z),(x+1,y1,z),(x+1,y1,z+1),(x+1,y0,z+1))
        if (x,z-1) not in S:q((x,y1,z),(x+1,y1,z),(x+1,y0,z),(x,y0,z))
        if (x,z+1) not in S:q((x,y0,z+1),(x+1,y0,z+1),(x+1,y1,z+1),(x,y1,z+1))
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bmesh.ops.dissolve_limit(bm,angle_limit=.01,verts=bm.verts,edges=bm.edges);me=bpy.data.meshes.new('b');bm.to_mesh(me);bm.free();o=bpy.data.objects.new('b',me);col.objects.link(o);me.materials.append(wm)
    return bev(o,bv,5,.9)
def horiz(cs):return max(x for x,_ in cs)>=max(y for _,y in cs)
def nodes(m):N=m.node_tree.nodes;return N,m.node_tree.links,next(n for n in N if n.type=='BSDF_PRINCIPLED')
def noise(N,L,scale,detail=3,dist=0.,sc_=(1,1,1),off=0.):
    tc=N.new('ShaderNodeTexCoord');mp=N.new('ShaderNodeMapping');mp.inputs['Location'].default_value=(off*3.7,off*1.3,off*2.1);mp.inputs['Scale'].default_value=sc_;L.new(tc.outputs['Object'],mp.inputs[0]);n=N.new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=scale;n.inputs['Detail'].default_value=detail;n.inputs['Distortion'].default_value=dist;L.new(mp.outputs[0],n.inputs['Vector']);return n.outputs[0],mp.outputs[0]
def ramp(N,L,fac,stops):
    r=N.new('ShaderNodeValToRGB');e=r.color_ramp.elements;e[0].position,e[0].color=stops[0][0],stops[0][1];e[1].position,e[1].color=stops[-1][0],stops[-1][1]
    for p,c in stops[1:-1]:x=e.new(p);x.color=c
    L.new(fac,r.inputs[0]);return r.outputs[0]
def bumpn(N,L,b,facs):
    pr=None
    for f,st,di in facs:
        bp=N.new('ShaderNodeBump');bp.inputs['Strength'].default_value=st;bp.inputs['Distance'].default_value=di;L.new(f,bp.inputs['Height'])
        if pr:L.new(pr,bp.inputs['Normal'])
        pr=bp.outputs[0]
    L.new(pr,b.inputs['Normal'])
def feltm(c,s):
    m=mat('felt',rough=.95,sheen=.35);N,L,b=nodes(m);f,_=noise(N,L,3.2,4,.4,off=s);g,_=noise(N,L,34,4,1.2,off=s);L.new(ramp(N,L,f,[(.3,lin(mixc(c[1],c[2],.12))),(.7,lin(mixc(c[1],c[0],.45)))]),b.inputs['Base Color']);bumpn(N,L,b,[(f,.25,.05),(g,.9,.03)]);return m
def cookiem(c,s):
    m=mat('cookie',rough=.78);N,L,b=nodes(m);k=[mixc(h,'#d9ab6c',.36) for h in c];f,_=noise(N,L,4.5,5,.5,off=s);g,_=noise(N,L,17,5,.3,off=s+4)
    base=ramp(N,L,f,[(.28,lin(mixc(k[1],'#a8763f',.30))),(.5,lin(k[1])),(.75,lin(k[0]))])
    # 가장자리는 더 구워진 색: 앞면에서 벗어날수록
    ge=N.new('ShaderNodeNewGeometry');sx=N.new('ShaderNodeSeparateXYZ');L.new(ge.outputs['Normal'],sx.inputs[0]);mr=N.new('ShaderNodeMapRange');mr.inputs[1].default_value=-.97;mr.inputs[2].default_value=-.45;mr.inputs[4].default_value=.62;L.new(sx.outputs[1],mr.inputs[0]);mx=N.new('ShaderNodeMixRGB');L.new(mr.outputs[0],mx.inputs[0]);L.new(base,mx.inputs[1]);mx.inputs[2].default_value=lin('#a06a38');L.new(mx.outputs[0],b.inputs['Base Color']);bumpn(N,L,b,[(f,.55,.09),(g,.7,.035)]);return m
def icem(c,s):
    m=mat('ice',rough=.12,coat=.8);N,L,b=nodes(m);f,v=noise(N,L,1.5,4,1.4,off=s);vo=N.new('ShaderNodeTexVoronoi');vo.feature='DISTANCE_TO_EDGE';vo.inputs['Scale'].default_value=.62;g,_=noise(N,L,2.2,3,off=s+9)
    ad=N.new('ShaderNodeVectorMath');ad.operation='MULTIPLY_ADD';L.new(g,ad.inputs[0]);ad.inputs[1].default_value=(.55,)*3;L.new(v,ad.inputs[2]);L.new(ad.outputs[0],vo.inputs['Vector'])
    base=ramp(N,L,f,[(.30,lin(mixc(c[1],c[2],.25))),(.52,lin(c[1])),(.78,lin(mixc(c[0],'#eaf6ff',.45)))])
    cr=ramp(N,L,vo.outputs[0],[(0.,(.34,.34,.34,1)),(.016,(.07,.07,.07,1)),(.07,(0,0,0,1))]);mx=N.new('ShaderNodeMixRGB');L.new(cr,mx.inputs[0]);L.new(base,mx.inputs[1]);mx.inputs[2].default_value=lin('#f0f9ff')
    # 얼음 면에 비치는 비스듬한 빛 띠
    wv=N.new('ShaderNodeTexWave');wv.bands_direction='DIAGONAL';wv.inputs['Scale'].default_value=.23;wv.inputs['Distortion'].default_value=.25;wv.inputs['Phase Offset'].default_value=s*1.7;L.new(v,wv.inputs['Vector']);bd=ramp(N,L,wv.outputs['Fac'],[(.80,(0,0,0,1)),(.84,(.26,.26,.26,1)),(1.,(.34,.34,.34,1))]);m3=N.new('ShaderNodeMixRGB');L.new(bd,m3.inputs[0]);L.new(mx.outputs[0],m3.inputs[1]);m3.inputs[2].default_value=lin('#eef8ff')
    lw=N.new('ShaderNodeLayerWeight');lw.inputs[0].default_value=.50;m2=N.new('ShaderNodeMixRGB');L.new(lw.outputs['Facing'],m2.inputs[0]);L.new(m3.outputs[0],m2.inputs[1]);m2.inputs[2].default_value=lin('#e6f4ff');L.new(m2.outputs[0],b.inputs['Base Color'])
    b.inputs['Subsurface Weight'].default_value=.35;b.inputs['Subsurface Radius'].default_value=(.10,.14,.18);bumpn(N,L,b,[(f,.35,.12)]);return m
def outline(cs,d):
    """칸 묶음의 바깥선을 d 만큼 안으로 들인 꼭짓점 (z 위쪽 좌표)"""
    S={(x,-y-1) for x,y in cs};E={}
    for x,z in S:
        for o,a,b in (((0,-1),(x,z),(x+1,z)),((1,0),(x+1,z),(x+1,z+1)),((0,1),(x+1,z+1),(x,z+1)),((-1,0),(x,z+1),(x,z))):
            if (x+o[0],z+o[1]) not in S:E[a]=b
    s=min(E);L=[s]
    while E[L[-1]]!=s:L.append(E[L[-1]])
    L=[np.array(p,float) for p in L];n=len(L);K=[]
    for i,p in enumerate(L):
        u,v=p-L[i-1],L[(i+1)%n]-p
        if abs(u@v)>.5:continue
        K.append(p+d*(np.array([-u[1],u[0]])+np.array([-v[1],v[0]])))
    return K
def stitches(cs,m):
    K=outline(cs,.155);n=len(K)
    for i in range(n):
        a,b=K[i],K[(i+1)%n];l=np.linalg.norm(b-a);u=(b-a)/l;k=max(1,round(l/.20));st=l/k
        for j in range(k):
            p,q=a+u*(j*st+st*.22),a+u*(j*st+st*.78);t=np.linspace(0,1,7);Q=np.array([[*(p+(q-p)*s),-.503-.012*math.sin(math.pi*s)] for s in t])[:,[0,2,1]];V,F=sweep(Q,np.array([.007,.012,.013,.013,.013,.012,.007]),10,up=(0,1,.01),cap=True);obj('st',V,F,m,True)
def surf(o,n,front=True):
    """다듬은(베벨 뒤) 면에서 고르게 뽑은 점과 법선"""
    dg=bpy.context.evaluated_depsgraph_get();me=o.evaluated_get(dg).to_mesh();me.calc_loop_triangles();T=np.empty(len(me.loop_triangles)*3,int);me.loop_triangles.foreach_get('vertices',T);T=T.reshape(-1,3);V=np.empty(len(me.vertices)*3);me.vertices.foreach_get('co',V);V=V.reshape(-1,3);A,B_,C_=V[T[:,0]],V[T[:,1]],V[T[:,2]];X=np.cross(B_-A,C_-A);ar=np.linalg.norm(X,axis=1);w=ar*((X[:,1]/np.maximum(ar,1e-9))<.3)*(A[:,1]<.1);i=rng.choice(len(T),n,p=w/w.sum());u,v=rng.random(n),rng.random(n);f=u+v>1;u[f],v[f]=1-u[f],1-v[f];return A[i]+(B_-A)[i]*u[:,None]+(C_-A)[i]*v[:,None],X[i]/ar[i][:,None]
def piece(skin,l,r):
    cs=cells(l,r);s=LET.index(l)+3;c=C[l]
    if skin=='wood':return block(cs,woodf('w',*c,s,0 if horiz(cs) else 2))
    if skin=='fixed':return block(cs,woodf('f','#f6ead6','#e3cfae','#c7ae86',s+31,0 if horiz(cs) else 2))
    if skin=='felt':
        o=block(cs,feltm(c,s),.13);stitches(cs,M_('thr','#e9dcc4',.9));Q,Nn=surf(o,26000);d=unit(Nn*.55+rng.normal(size=Q.shape)*.55);cc=np.array(lin(mixc(c[1],c[0],.4))[:3])*(.82+.4*rng.random(len(Q)))[:,None];hair(Q,d,.022+.022*rng.random(len(Q)),.0035,cc,fur,None,.1);return o
    if skin=='cookie':
        o=block(cs,cookiem(c,s),.16);r2=np.random.default_rng(s*10+r);chip=M_('chip','#5b3a28',.4,coat=.35)
        for x,y in cs:
            K=[]
            for _ in range(int(r2.integers(1,4))):
                for _ in range(30):
                    p=r2.uniform(.2,.8,2)
                    if all(np.hypot(*(p-q))>.27 for q in K):K.append(p);break
            for p in K:k=r2.uniform(.058,.095);sph((x+p[0],-.495,-y-1+p[1]),(k*1.15,k*.75,k),chip,None,(0,r2.uniform(0,3),0),20)
        return o
    if skin=='ice':return block(cs,icem(c,s),.11)
# ---------- 햄스터
KIND={
 'normal':dict(s=.345,fu='#efab58',fd='#b8732c',be='#fff4e0',eye=1.08,ear='#c98645'),
 'tiny':dict(s=.274,fu='#f3dcb4',fd='#dcbd8c',be='#fffaf0',eye=1.42,ear='#e0c090'),
 'big':dict(s=.407,fu='#d58c45',fd='#8a5026',be='#fbe8cc',eye=.95,ear='#9a5c2c'),
 'brave':dict(s=.345,fu='#efab58',fd='#b8732c',be='#fff4e0',eye=1.08,ear='#c98645')}
def ham2(kind='normal',sc=0,pose='idle',nh=9000,thick=1.35,s=None,extra=None):
    """몸 = 반지름 1 공. 얼굴은 -y. 머리(모자 자리)는 시점마다 고정이고 팔다리·표정만 바뀐다"""
    K=KIND[kind];run=pose.startswith('run');ph=int(pose[3:])*np.pi/3 if run else 0;view='run' if run else 'climb' if pose=='climb' else 'front'
    e=empty((0,0,0),s or K['s'],(0,0,{'run':.92,'climb':np.pi-.30,'front':.34 if pose=='peek' else 0}[view]));fu,fd,be=[np.array(lin(K[k])[:3]) for k in ('fu','fd','be')];big=kind=='big'
    def shp(d):
        d=np.atleast_2d(d);x,y,z=d.T;r=1+(.15 if big else .09)*np.exp(-(((np.abs(x)-.62)/.3)**2+((z+.05)/.28)**2))*ss(.2,-.5,y)-.03*ss(.5,1,z);p=d*r[:,None]*np.array([1.05,.96,.98])
        if big:p=p*np.stack([1+.13*ss(.35,-.35,z),1+.08*ss(.35,-.35,z),np.ones(len(z))],1)
        if run:p[:,1]*=1+.24*ss(-.1,.6,y);p[:,2]*=1-.12*ss(-.2,-.8,z)
        return p
    def cl(d):
        x,y,z=d.T;b=ss(-.02,.24,(-y)*.62-z*.62-.20-np.abs(x)*.12);ch=np.exp(-(((np.abs(x)-.44)/.24)**2+((z+.02)/.18)**2))*ss(0,-.5,y);b=np.maximum(b,ss(.25,.6,ch));mz=np.exp(-((x/.2)**2+((z-.12)/.17)**2))*ss(0,-.5,y);b=np.maximum(b,ss(.35,.75,mz));dk=ss(.45,.95,z)*np.exp(-(x/.22)**2)*.85+ss(.2,.9,y)*.35
        if view=='climb':dk=np.maximum(dk,np.exp(-(x/.16)**2)*.9*ss(-.2,.3,y))
        c=fu+(fd-fu)*np.clip(dk,0,1)[:,None];c=c+(be-c)*b[:,None]
        if big:
            k=ss(.42,.72,np.exp(-(((np.abs(x)-.80)/.24)**2+((z-.02)/.27)**2))*ss(.55,-.2,y));c=c+(np.array(lin('#6e3d1e')[:3])-c)*(k*.92)[:,None]
        return c
    bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=5,radius=1);D=np.array([v.co for v in bm.verts]);S=shp(D)
    for v,p in zip(bm.verts,S):v.co=p
    me=bpy.data.meshes.new('b');bm.to_mesh(me);bm.free();me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));at_=me.color_attributes.new('Col','FLOAT_COLOR','POINT');at_.data.foreach_set('color',np.c_[cl(D),np.ones(len(D))].astype(np.float32).ravel());me.materials.append(fur);o=bpy.data.objects.new('b',me);col.objects.link(o);o.parent=e
    def on(x,z,out=0):y=-math.sqrt(max(0,1-x*x-z*z));return shp(np.array([[x,y,z]]))[0]*(1+out)
    earm=M_('ear'+kind,K['ear'],.7,sheen=.5);armm=M_('arm'+kind,K['fu'],.8,sheen=.5);ink=M_('ink','#2a1712',.35,coat=.4);scl=M_('scl','#fffdf6',.25,coat=.8)
    # 눈
    ex,ez,k=.38,.29,K['eye'];eye={'happy0':'joy','happy1':'joy','cheer':'joy','sleep':'shut','dizzy':'spin','scared':'wide','wow':'wide'}.get(pose,'dot');lk,lz={'peek':(.035,.0),'think':(.04,.05)}.get(pose,(0,0));arc=None;hr0=0 if eye in('joy','shut') else .21*k;hole=[(ex,ez,hr0),(-ex,ez,hr0),(0,.13,.10)]
    for q in (-1,1):
        p=on(q*ex,ez,-.03)
        if eye in('dot','wide'):
            if eye=='wide':sph(p*.985,(.228*k,.10,.238*k),ink,e,(0,0,q*.35));sph(p,(.205*k,.11,.215*k),scl,e,(0,0,q*.35));pr,pp=(.085*k,.05,.090*k),p+np.array([0,-.085,0]);sph(pp,pr,black,e,(0,0,q*.35));sph(pp+np.array([-.03,-.05,.035]),.024,white,e,seg=16)
            else:
                sph(p,(.150*k,.11,.165*k),black,e,(0,0,q*.35));sph(p+np.array([(-.045+lk)*k,-.098,(.065+lz)*k]),.043*k,white,e,seg=16);sph(p+np.array([(.05+lk)*k,-.092,(-.05+lz)*k]),.020*k,white,e,seg=12)
        elif eye in('joy','shut'):
            a=np.linspace(.12,np.pi-.12,14);sg=1 if eye=='joy' else -1;w=.155*max(k,1);arc=np.array([(ex+w*math.cos(t),ez-.05*sg+.13*sg*math.sin(t)) for t in a]);Q=np.array([on(q*ex+w*math.cos(t),ez-.05*sg+.13*sg*math.sin(t),.035) for t in a]);pipe(Q,np.r_[.026,np.full(12,.046),.026],ink,e,10,up=(0,0,1))
        else:
            sph(p,(.200*k,.10,.205*k),scl,e,(0,0,q*.35));a=np.linspace(0,4.3*np.pi,60);Q=np.array([on(q*ex+q*(.012+.0125*t)*k*math.cos(t),ez+(.012+.0125*t)*k*math.sin(t),.085) for t in a]);pipe(Q,.021,ink,e,8,up=(0,1,0))
    # 귀
    dr={'scared':.55,'dizzy':.35,'sleep':.25}.get(pose,0)
    for q in (-1,1):
        w=dr*q;g=empty((q*(.62+.10*dr),.02,.80-.16*dr),1,(.15,q*.32+w*.9,q*-.35),e);sph((0,0,0),(.29,.13,.29),earm,g);sph((q*-.005,-.10,0),(.19,.075,.19),pink,g)
    # 코·입
    sph(on(0,.155,.035),(.085,.055,.06),pink,e)
    mo={'fall':'open','happy0':'open','happy1':'open','cheer':'open','dizzy':'tongue','scared':'wave','wow':'o','think':'flat'}.get(pose,'run' if run else 'w')
    if mo in('open','run'):
        p=on(0,-.02,.0);z=1.25 if mo=='open' else .85;sph(p,(.155*z,.06,.125*z),mouth,e);sph(p+np.array([0,-.035,-.065*z]),(.095*z,.04,.05*z),pink,e);hole.append((0,-.02,.17*z))
        for q in (-1,1):sph(p+np.array([q*.032,-.052,.085*z]),(.031,.018,.045),tooth,e,seg=16)
    elif mo=='o':p=on(0,-.05,.0);sph(p,(.12,.06,.155),mouth,e);sph(p+np.array([0,-.035,-.085]),(.075,.03,.05),pink,e);hole.append((0,-.05,.18))
    elif mo=='wave':t=np.linspace(-1,1,28);Q=np.array([on(.17*u,.0+.028*math.sin(u*8.5),.03) for u in t]);pipe(Q,.020,mouth,e,8,up=(0,0,1))
    elif mo=='flat':Q=np.array([on(.02+.10*u,.02+.03*u,.03) for u in np.linspace(-1,1,9)]);pipe(Q,.018,mouth,e,8,up=(0,0,1))
    else:
        for q in (-1,1):a=np.linspace(0,np.pi,12);Q=np.array([on(q*.065+.065*math.cos(t),.055-.055*math.sin(t),.028) for t in a]);pipe(Q,.016,mouth,e,8,up=(0,0,1))
        if mo=='tongue':p=on(.05,-.06,.03);sph(p,(.075,.045,.115),M_('tng','#e8808e',.4,coat=.4),e,(.2,0,0));hole.append((.05,-.06,.12))
    # 팔 (어깨 → 손)
    H={'idle':[(.36,-.90,-.66)]*2,'fall':[(1.10,-.42,.62)]*2,'climb':[(1.02,.10,.78),(1.02,.10,.46)],'peek':[(.40,-.90,-.66),(.60,-1.00,.62)],'happy0':[(1.12,-.40,.62),(1.12,-.46,-.42)],'happy1':[(1.12,-.46,-.42),(1.12,-.40,.62)],'scared':[(.24,-1.08,-.16)]*2,'dizzy':[(1.10,-.44,-.62),(1.12,-.44,-.30)],'sleep':[(.17,-.93,-.66)]*2,'cheer':[(1.10,-.42,.60)]*2,'think':[(.40,-.93,-.66),(.20,-1.10,-.17)],'wow':[(.86,-.86,-.10)]*2}.get(pose)
    if H:
        for q,h in zip((-1,1),H):
            h=np.array(h)*np.array([q,1,1]);out=abs(h[0])>.84;a=np.array([q*(.86 if pose=='peek' and q>0 else .80 if out else .66),.05 if view=='climb' else -.36 if out else -.62,-.10 if h[2]>.2 else (-.45 if out else -.55)]);capsule(a,h+(a-h)*.12,.19,.135,armm,e)
            if nh>20000:  # 크게 보는 그림은 팔에도 털
                m_=nh//18;b=h+(a-h)*.16;ax=(b-a)/np.linalg.norm(b-a);t=rng.random(m_)[:,None];d=rng.normal(size=(m_,3));d=unit(d-(d@ax)[:,None]*ax);hair(a+(b-a)*t+d*(.19-.055*t),unit(d*.55+ax*.8+rng.normal(size=(m_,3))*.12),.055+.03*rng.random(m_),.0085*thick,(fu+(be-fu)*.10)*(.80+.42*rng.random(m_))[:,None],fur,e,.1)
            sph(h,(.135,.115,.14),skin,e)
            u=unit((h-a)[None])[0]
            for j in (-1,0,1):sd=np.array([1,0,0]) if abs(u[2])>.5 else np.array([0,0,1]);sph(h+u*.10+sd*j*.07+np.array([0,-.03,0]),(.047,.05,.047),skin,e,seg=16)
    # 발
    if run:
        for q in (-1,1):
            for fr,y0 in ((1,-.46),(0,.62)):
                t=ph+(0 if (q>0)==bool(fr) else np.pi);y=y0-.40*math.cos(t);lift=.27*max(0,math.sin(t));z=-.98+lift;tilt=.5*math.sin(t)*(1 if math.sin(t)>0 else .3);top=np.array([q*.42,y0*.9,-.60]);ft=np.array([q*.40,y,z]);capsule(top,ft+np.array([0,.06,.05]),.24 if not fr else .19,.115,armm,e)
                g=empty(ft,1,(-tilt,0,0),e);sph((0,-.07,0),(.125,.205,.085),skin,g)
                for j in (-1,0,1):sph((j*.070,-.245,.0),(.044,.060,.044),skin,g,seg=16)
    else:
        FT={'fall':[(.56,-.72,-.90,.5)]*2,'climb':[(.52,-.55,-.86,.3),(.52,-.55,-.98,.3)],'happy0':[(.42,-.60,-.95,.2),(.80,-.60,-.80,.9)],'happy1':[(.80,-.60,-.80,.9),(.42,-.60,-.95,.2)],'cheer':[(.48,-.62,-.93,.3)]*2,'dizzy':[(.60,-.66,-.90,.6),(.56,-.66,-.93,.5)],'scared':[(.26,-.60,-.95,0)]*2,'peek':[(.34,-.50,-.97,.1)]*2}.get(pose,[(.42,-.60,-.95,.25)]*2)
        for q,(x,y,z,tw) in zip((-1,1),FT):
            g=empty((q*x,y,z),1,(-.35,q*tw,q*-.25),e);sph((0,0,0),(.19,.25,.125),skin,g)
            for j in (-1,0,1):sph((j*.085,-.23,.02),(.052,.07,.052),skin,g,seg=16)
    if view!='front':sph((0,1.20 if run else 1.0,-.52),(.12,.13,.12),skin,e)  # 꼬리
    if pose in('scared',):  # 식은땀
        m=M_('sweat','#a9d3ea',.12,coat=1);sph((.80,-.92,.56),(.075,.06,.095),m,e,seg=24);lathe([(.066,0),(.045,.07),(.015,.14),(.001,.16)],m,e,(.80,-.92,.60),seg=20)
    # 목도리
    scm=SC[sc];a=np.linspace(0,2*np.pi,97);zz=-.33;R=math.sqrt(1-zz*zz);Q=np.array([shp(np.array([[R*math.cos(t),R*math.sin(t),zz]]))[0]*np.array([1.035,1.035,1])+np.array([0,0,.03*math.sin(3*t)]) for t in a]);sg=20;V=[]
    for p in Q[:-1]:
        nr=np.array([p[0],p[1],0]);nr/=np.linalg.norm(nr)
        for j in range(sg):q=2*np.pi*j/sg;V.append(p+nr*math.cos(q)*.125+np.array([0,0,1])*math.sin(q)*.200)
    n=len(Q)-1;P(obj('sc',V,[(i*sg+j,i*sg+(j+1)%sg,((i+1)%n)*sg+(j+1)%sg,((i+1)%n)*sg+j) for i in range(n) for j in range(sg)],scm,True),e)
    def at(t,out):x,y=R*math.cos(t),R*math.sin(t);return shp(np.array([[x,y,zz]]))[0]*np.array([1+out,1+out,1])
    if run:
        b0=at(np.pi*1.02,.13);wv=lambda i:.10*math.sin(ph+i*1.5)
        TL=[[b0+np.array(d) for d in ((0,0,0),(-.06,.34,.06+wv(1)),(-.05,.70,.02+wv(2)*1.3),(-.02,1.02,.06+wv(3)*1.5))],[b0+np.array(d) for d in ((0,0,-.03),(-.10,.26,-.10+wv(2)),(-.10,.55,-.20+wv(3)*1.2))]]
    elif view=='climb':b0=at(np.pi*.40,.12);TL=[[b0+np.array(d) for d in ((0,0,0),(.0,.10,-.22),(.03,.08,-.42),(.02,.05,-.58))],[b0+np.array(d) for d in ((0,0,0),(-.12,.10,-.18),(-.20,.09,-.36),(-.24,.05,-.46))]]
    elif pose=='fall':b0=at(-.75,.10);TL=[[b0+np.array(d) for d in ((0,-.05,0),(.22,-.10,.10),(.42,-.08,.34),(.52,-.05,.62))]]
    else:
        b0=on(.42,-.33,.10);sw={'happy0':.22,'happy1':-.12,'cheer':.15,'dizzy':.10}.get(pose,0);TL=[[b0+np.array(d) for d in ((0,-.03,-.05),(.03+sw*.3,-.09,-.25),(.06+sw*.7,-.05,-.43),(.05+sw,.02,-.57))]]
    sph(b0,(.17,.13,.19),scm,e)
    for i,Q in enumerate(TL):ribbon(Q,scm,e,i,flat=view=='run')
    if kind=='brave':brave(e,shp,view,ph,pose)
    if extra:extra(e,on,shp)
    # 털
    nh=int(nh*(1.15 if big else 1));D=unit(rng.normal(size=(nh*2,3)));kp=np.abs(D[:,2]+.33)>.12
    if kind=='brave':kp&=np.abs(D[:,2]-.60)>.075
    for hx,hz,hr in hole:kp&=~((D[:,1]<0)&(np.hypot(D[:,0]-hx,D[:,2]-hz)<hr*.80))
    if arc is not None:kp&=~((D[:,1]<0)&(np.hypot(np.abs(D[:,0])[:,None]-arc[None,:,0],D[:,2][:,None]-arc[None,:,1]).min(1)<.055))
    D=D[kp][:nh];n=len(D);S=shp(D);fl=np.array([0,.55,-.55])+np.c_[D[:,0]*.5,np.zeros(n),np.zeros(n)];fl=fl-(fl*D).sum(1)[:,None]*D;dr_=unit(D*.62+fl*.75+rng.normal(size=(n,3))*.17);fc=ss(-.35,-.8,D[:,1])*ss(-.2,.1,D[:,2]);ln=(.080+.042*rng.random(n))*(1-.5*fc)*(.85 if kind=='tiny' else 1)
    hair(S*.992,dr_,ln,.0085*thick,cl(D)*(.80+.42*rng.random(n))[:,None],fur,e);return e
def ribbon(Q,m,par,qi=0,flat=False,w0=.115,w1=.07,fringe=9):
    """목도리 끝자락"""
    Q=curve(Q,60);t=np.linspace(0,1,60);w=w0+w1*t;T=np.gradient(Q,axis=0);T=unit(T);U=np.tile([-1.,0,0] if flat else [0,1.,0],(60,1));U-=(U*T).sum(1)[:,None]*T;U=unit(U);N=np.cross(T,U);tw=.35*np.sin(t*5+qi*2)*t;U2=U*np.cos(tw)[:,None]+N*np.sin(tw)[:,None];N2=np.cross(T,U2);sg=20;a=np.linspace(0,2*np.pi,sg,endpoint=False);ca=np.sign(np.cos(a))*np.abs(np.cos(a))**.6;sa=np.sign(np.sin(a))*np.abs(np.sin(a))**.8
    V=(Q[:,None]+N2[:,None]*(ca[None,:,None]*w[:,None,None])+U2[:,None]*(sa*.05)[None,:,None]).reshape(-1,3);F=[(i*sg+j,i*sg+(j+1)%sg,(i+1)*sg+(j+1)%sg,(i+1)*sg+j) for i in range(59) for j in range(sg)]+[tuple(59*sg+j for j in range(sg))];P(obj('t',V,F,m,True),par)
    for u in np.linspace(-.86,.86,fringe):
        p0=Q[-1]+N2[-1]*u*w[-1];Z=np.array([p0+T[-1]*v*.17+N2[-1]*(u*.04*v)+np.array([0,0,-.03*v*v]) for v in np.linspace(-.05,1,6)]);pipe(Z,np.linspace(.026,.018,6),m,par,8)
def brave(e,shp,view,ph,pose):
    y=M_('cape','#dcb03e',.7,sheen=.4);cr=M_('capei','#b98a2c',.8);g=M_('emb','#fff3d6',.5)
    # 이마 띠와 매듭
    z=.60;R=math.sqrt(1-z*z);Q=np.array([shp(np.array([[R*math.cos(t),R*math.sin(t),z]]))[0] for t in np.linspace(0,2*np.pi,65)]);V=[];sg=14
    for p in Q[:-1]:
        nr=np.array([p[0],p[1],p[2]*.9]);nr/=np.linalg.norm(nr);tg=np.cross(nr,[0,0,1]);tg/=np.linalg.norm(tg);up=np.cross(tg,nr)
        for j in range(sg):q=2*np.pi*j/sg;V.append(p+nr*(.02+math.cos(q)*.055)+up*math.sin(q)*.098)
    P(obj('hb',V,[(i*sg+j,i*sg+(j+1)%sg,((i+1)%64)*sg+(j+1)%sg,((i+1)%64)*sg+j) for i in range(64) for j in range(sg)],y,True),e)
    d=np.array([0,-R,z]);p=shp(d[None])[0];sph(p*1.075,(.085,.03,.085),g,e,(.6,0,0))
    if view!='front':
        a=1.95 if view=='run' else 1.2;b=shp(np.array([[R*math.cos(a),R*math.sin(a),z]]))[0]*1.05;b=b if view!='run' else shp(np.array([[-R*.75,R*.66,z]]))[0]*1.05;sph(b,.09,y,e);w=.07*math.sin(ph)
        for k in (0,1):ribbon([b,b+np.array([-.04,.18,.05-.10*k+w]),b+np.array([-.05,.42,-.02-.20*k-w])],y,e,k,True,.05,.05,0)
    # 망토
    U=np.linspace(-1,1,33);W=np.linspace(0,1,14);V=[]
    for v in W:
        for u in U:
            t=np.pi/2+u*(1.45 if view!='run' else 1.25);r=1.06+(.38 if view!='run' else .16)*v**.8+.05*v*math.sin(u*11+ph);x,yy=r*math.cos(t)*1.03,r*math.sin(t);z=(-.52-.50*v if view=='climb' else -.26-.74*v)+.03*v*math.cos(u*11)
            if view=='run':yy+=.72*v+.08*v*math.sin(ph+v*3);z=-.12+.20*v-.62*v*abs(u)+.09*v*math.sin(ph+u*2+v*3)
            if pose=='fall':z+=.30*v*v;x*=1+.12*v
            V.append((x,yy,z))
    n=len(U);o=P(obj('cp',V,[(i*n+j,i*n+j+1,(i+1)*n+j+1,(i+1)*n+j) for i in range(len(W)-1) for j in range(n-1)],y,True),e);s=o.modifiers.new('s','SOLIDIFY');s.thickness=.05;s.offset=0;b=o.modifiers.new('b','BEVEL');b.width=.015;b.segments=2;b.limit_method='ANGLE'
