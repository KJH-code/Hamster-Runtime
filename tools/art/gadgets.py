"""부품·고양이·집·틀·모자·아이콘·제목 모형. models.py 다음에 같은 이름공간에서 실행된다."""
GOLD=lambda:M_('gold','#e3ab2f',.30,metal=.35,coat=.6)
GOLDD=lambda:M_('goldd','#b98026',.36,metal=.4,coat=.4)
CREAM=lambda:M_('cream','#f3e7cf',.45,coat=.3)
STEEL=lambda:M_('steel','#5d6883',.38,metal=.3,coat=.4)
DARK=lambda:M_('dark','#2b2a3c',.7)
# ---------- 고리·마개·굴·문
AX={'N':(0,1),'E':(1,0),'S':(0,-1),'W':(-1,0)}
def ringx(par,m,r0=.375,hw=.08,th=.045,x=0):
    """로컬 x 축을 도는 고리 (튜브가 x 축으로 지남)"""
    t=np.linspace(-1,1,9);pr=[(r0+th*math.sqrt(max(0,1-u**4)),x+u*hw) for u in t]+[(r0-.03,x+hw),(r0-.03,x-hw),(r0,x-hw)];return lathe(pr,m,par,rot=(0,np.pi/2,0),seg=64)
def side(s,cell=False):
    """그 변의 가운데에서 바깥이 로컬 +x 인 틀. cell=True 면 앵커가 칸 왼쪽 위"""
    dx,dz=AX[s];o=(.5+dx*.5,0,-.5+dz*.5) if cell else (0,0,0);return empty(o,1,(0,-math.atan2(dz,dx),0))
def ring_(o):e=empty((0,0,0),1,(0,0 if o=='h' else np.pi/2,0));ringx(e,GOLD(),.375,.062,.040)
def open_(s):
    e=side(s);ringx(e,M_('openm','#d98c4a',.32,coat=.5),.375,.075,.052,-.085);ringx(e,CREAM(),.375,.020,.060,-.085)
def plug_(s):
    e=side(s);ck=wood('ck','#c9a27a','#a97c54','#855c3a',9,2);lathe([(.001,-.26),(.27,-.26),(.30,-.235),(.352,-.05),(.352,-.02)],ck,e,rot=(0,np.pi/2,0));ringx(e,GOLDD(),.372,.055,.050,-.065);lathe([(.30,-.12),(.30,.012),(.27,.030),(.001,.030)],ck,e,rot=(0,np.pi/2,0))
WC=(('#9a7ad0','#4a3570'),('#5fb39b','#245648'))
def warp_(p,s):
    e=side(s,True);c,d=WC[p];m=M_('wp%d'%p,c,.28,coat=.6,emit=.22);dm=M_('wd%d'%p,d,.5,emit=.12)
    ringx(e,m,.385,.085,.060,-.085);sph((-.18,0,0),(.13,.355,.355),dm,e)
    for k in range(3):  # 안쪽 소용돌이
        a=np.linspace(0,1.25*np.pi,24)+k*2*np.pi/3;R=.09+.23*np.linspace(0,1,24);Q=np.stack([-.18-.13*np.sqrt(1-(R/.365)**2),R*np.cos(a),R*np.sin(a)],1);pipe(Q,np.linspace(.010,.026,24),m,e,8,up=(1,0,0))
DC=(('#c9474a','#f3dcd2'),('#4a7cc9','#d6e4f3'))
def door_(c,o):
    """색깔 문: 튜브를 막는 두꺼운 색 고리 + 무늬(빨강 = 줄, 파랑 = 점)"""
    e=empty((.5,0,-.5),1,(0,0 if o=='h' else np.pi/2,0));m=M_('do%d'%c,DC[c][0],.38,coat=.5);k=M_('dk%d'%c,DC[c][1],.45,coat=.3);ringx(e,m,.375,.125,.070);ringx(e,GOLD(),.375,.022,.082,-.118);ringx(e,GOLD(),.375,.022,.082,.118)
    if c==0:
        for z in (-.24,-.08,.08,.24):r=math.sqrt(.447**2-z*z);pipe([(-.075,-r,z-.035),(.075,-r,z+.035)],.026,k,e,10,up=(0,1,0))
    else:
        for z in (-.26,0,.26):sph((0,-math.sqrt(.447**2-z*z),z),(.052,.026,.052),k,e,seg=20)
# ---------- 기어·모터·ㄱ자 관
def gear_(f,d=0):
    """10 톱니. f 가 하나 늘 때 시계(d>=0)·반시계(d<0)로 4.5도. 장식은 10겹이라 8장이 이어진다"""
    e=empty((.5,-.62,-.5));g=empty((0,0,0),1,(0,(-1 if d<0 else 1)*f*np.pi/40,0),e);m=GOLD() if not d else M_('mot','#d86f35',.34,coat=.6);r=.5;k=240;Q=[]
    for i in range(k):a=2*np.pi*i/k;u=(i%24)/24;h=np.clip((.5-abs(u-.5))*9-1.6,0,1);R=r*(.86+.24*h);Q.append((R*math.cos(a+np.pi/10*-1),R*math.sin(a+np.pi/10*-1)))
    a=np.linspace(0,2*np.pi,k,endpoint=False)-np.pi/10;rows=[[(p[0],.08,p[1]) for p in Q],[(p[0],-.08,p[1]) for p in Q]]+[[(rr*math.cos(t),y,rr*math.sin(t)) for t in a] for rr,y in ((.395,-.08),(.380,-.105),(.345,-.105),(.310,-.010),(.19,-.010))];V=[v for R in rows for v in R];F=[(j*k+i,j*k+(i+1)%k,(j+1)*k+(i+1)%k,(j+1)*k+i) for j in range(6) for i in range(k)]+[tuple(6*k+i for i in range(k))]
    o=obj('g',V,F,m);bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(o.data);bm.free();b=o.modifiers.new('v','BEVEL');b.width=.016;b.segments=3;b.limit_method='ANGLE';o.parent=g;sm=GOLDD() if not d else M_('motd','#a9562a',.4,coat=.4)
    for i in range(10):t=i*np.pi/5+np.pi/10;sph((.250*math.cos(t),-.012,.250*math.sin(t)),(.026,.022,.026),sm,g,seg=16)
    if not d:lathe([(.001,.215),(.05,.210),(.095,.185),(.120,.140),(.130,.100),(.165,.085),(.170,.0)],GOLDD(),e,rot=(np.pi/2,0,0));return
    lathe([(.001,.135),(.18,.135),(.208,.118),(.215,.0)],M_('mhub','#54403c',.45,coat=.3),e,rot=(np.pi/2,0,0));s=1 if d>0 else -1;a=np.linspace(2.5,-1.7,30)*1.;Q=np.array([(s*.125*math.cos(t),-.150,.125*math.sin(t)) for t in a]);pipe(Q,.028,CREAM(),e,10,up=(0,1,0));p,q=Q[-1],Q[-1]-Q[-3];q/=np.linalg.norm(q);n=np.array([-q[2],0,q[0]]);bev(P(obj('ar',[p+n*.078-q*.005,p-n*.078-q*.005,p+q*.105,p+n*.078-q*.005+(0,.03,0),p-n*.078-q*.005+(0,.03,0),p+q*.105+(0,.03,0)],[(0,1,2),(5,4,3),(0,3,4,1),(1,4,5,2),(2,5,3,0)],CREAM()),e),.008,2)
def elbow_():
    """위와 오른쪽을 잇는 홈이 난 원판. 홈 위에 햄스터, 그 위에 tube/front 를 겹친다"""
    e=empty((.5,-.5,-.5));n=230;u=np.linspace(-.47,.47,n);X,Z=np.meshgrid(u,u);R=np.hypot(X,Z);d=np.abs(np.hypot(X-.5,Z-.5)-.5);dep=np.sqrt(np.clip(1-(d/.335)**2,0,1))*.30;lip=.035*np.exp(-((d-.375)/.035)**2);Y=dep-lip-.02+.05*ss(.42,.47,R);V=np.stack([X,Y,Z],-1).reshape(-1,3);ok=(R<.468);F=[]
    for i in range(n-1):
        for j in range(n-1):
            if ok[i,j] and ok[i+1,j] and ok[i,j+1] and ok[i+1,j+1]:k=i*n+j;F.append((k,k+1,k+n+1,k+n))
    m=mat('el',rough=.5,coat=.3,attr='Col');o=obj('el',V,F,m,True);at=o.data.color_attributes.new('Col','FLOAT_COLOR','POINT');g=ss(.385,.350,d).reshape(-1,1);w=ss(.030,.012,np.abs(d-.375)).reshape(-1,1);c=np.array(lin('#cdbb9c'))*(1-g)+np.array(lin('#8d7a86'))*g;c=c*(1-w)+np.array(lin('#d8a63a'))*w;at.data.foreach_set('color',c.astype(np.float32).ravel());o.parent=e
    a=np.linspace(0,2*np.pi,97)
    lathe([(.440,.06),(.452,.085),(.475,.085),(.490,.055),(.490,-.05)],GOLDD(),e,rot=(np.pi/2,0,0),seg=96)
    sph((-.27,-.045,-.27),(.040,.022,.040),GOLDD(),e,seg=20)
def sensor_(down):
    lathe([(.001,0),(.33,0),(.35,.02),(.34,.045),(.30,.055),(.001,.055)],GOLDD(),None,(.5,-.52,-.885));z=.035 if down else .125;m=M_('sg1','#86d79a',.3,emit=.55) if down else M_('sg0','#5fb377',.34,coat=.6);lathe([(.27,0),(.27,z*.5),(.24,z*.85),(.15,z),(.001,z*1.04)],m,None,(.5,-.52,-.832))
def tramp_(f):
    """0 평소, 1 살짝, 2 깊게, 3 튀어 오름. 오른쪽 위를 보게 기울었다"""
    h,ti,sag=[(.40,.17,.02),(.27,.20,.10),(.17,.13,.15),(.50,.20,.015)][f];pk=M_('trr','#d0688c',.36,coat=.5);net=M_('trn','#a79bc9',.6);sp=M_('trs','#d9d7e2',.32,metal=.3,coat=.4);bs=STEEL()
    box(.08,.92,-.75,-.15,-1.0,-.93,bs,.03);e=empty((.5,-.45,-.93+h),1,(0.24,ti,0));a=np.linspace(0,2*np.pi,65);V,F=sweep(np.array([(.42*math.cos(t),.32*math.sin(t),0) for t in a]),.068,16,up=(0,0,1));P(obj('t',V,F,pk,True),e);lathe([(.001,-sag+.01),(.12,-sag*.92+.01),(.25,-sag*.55+.01),(.38,.01)],net,e,sc_=(1,.76,1))
    for q in (-1,1):
        for y in (-.62,-.30):
            top=h+(-q*.29*math.tan(ti))-.03;k=np.linspace(0,1,90);Q=np.stack([.5+q*.29+.060*np.cos(k*4.5*2*np.pi),y+.060*np.sin(k*4.5*2*np.pi),-.94+top*k],1);V,F=sweep(Q,.021,8,up=(.3,.2,1));obj('sp',V,F,sp,True)
def cannon_():
    e=empty((.5,-.55,-.5));b=M_('cn','#56617f',.36,metal=.25,coat=.5);g=GOLD();rot=(0,np.pi/2,0)
    lathe([(.001,-.30),(.18,-.29),(.32,-.21),(.395,-.05),(.41,.08),(.375,.40),(.385,.46),(.435,.49),(.445,.55),(.43,.60),(.385,.615),(.335,.60),(.31,.45),(.30,.30),(.001,.28)],b,e,rot=rot,seg=72);ringx(e,g,.400,.032,.030,.10);ringx(e,g,.385,.022,.028,.36);sph((-.33,0,0),(.075,.085,.085),g,e,seg=24)
    sph((-.02,-.36,-.10),(.155,.10,.155),GOLDD(),e);sph((-.02,-.45,-.10),(.065,.04,.065),g,e,seg=20)
    # 심지
    pipe([(-.10,-.12,.34),(-.14,-.14,.44),(-.22,-.14,.47)],.022,CREAM(),e,10,n=16);sph((-.24,-.14,.475),.036,M_('fuse','#e59a55',.4,emit=.5),e,seg=16)
def golds(e,s,m,m2,rot=.35):
    g=empty((0,0,0),1,(0,rot,0),e);o=sph((0,0,0),(s*.56,s*.30,s),m,g,(0,0,0),40)
    for v in o.data.vertices:q=v.co.z;v.co.x*=1-.45*max(q,0)
    for u in (-.45,0,.45):t=np.linspace(-.62,.72,16);Q=np.array([(s*.56*(1-.45*max(k,0))*math.sqrt(1-k*k)*u,-s*.30*math.sqrt(max(0,1-k*k-u*u*(1-k*k)))-.002,s*k) for k in t]);pipe(Q,np.sin(np.linspace(.2,np.pi-.2,16))*s*.055+.002,m2,g,8,up=(1,0,0))
def seed_():
    e=empty((.5,-.4,-.5));loop(.375,.12,.026,M_('halo','#e6c667',.35,emit=.30),e);golds(e,.29,M_('gs','#dfaa38',.30,metal=.25,coat=.7),M_('gs2','#f6e6b4',.4))
def seedicon_(on):
    e=empty((.4,0,-.4));golds(e,.34,*((M_('gs','#dfaa38',.30,metal=.25,coat=.7),M_('gs2','#f6e6b4',.4)) if on else (M_('go','#4a5470',.7),M_('go2','#5b6684',.7))),.28)
def crownm(par,m,gm_,s=1.,h=.42,flare=.10):
    k=10;prof=[(0,0),(.12,0),(.30,.25),(1,1.)];n=k*12;V=[];rr=.52
    top=lambda t:.20+(h-.20)*abs(1-2*((t*k/2/np.pi*.5*1.)%1)) 
    A=np.linspace(0,2*np.pi,n,endpoint=False)
    for off in (0,-.05):
        for z in (0,1):
            for t in A:hh=z*top(t);r=(rr+off)*(1+flare*hh/h);V.append((r*math.cos(t),r*math.sin(t),hh))
    F=[]
    for i in range(n):j=(i+1)%n;F+=[(i,j,n+j,n+i),(2*n+j,2*n+i,3*n+i,3*n+j),(n+i,n+j,3*n+j,3*n+i),(j,i,2*n+i,2*n+j)]
    o=bev(P(obj('cr',V,F,m),par),.012,2,.6);a=np.linspace(0,2*np.pi,65);Q=np.stack([(rr+.005)*np.cos(a),(rr+.005)*np.sin(a),np.full(65,.05)],1);V,F=sweep(Q,.040,12,up=(0,0,1));P(obj('cb',V,F,m,True),par)
    for i in range(k//2):t=2*np.pi*i/5;sph(((rr*(1+flare))*math.cos(t),(rr*(1+flare))*math.sin(t),h+.02),.050,m,par,seg=20)
    for i in range(5):t=2*np.pi*(i+.5)/5;sph((rr*1.05*math.cos(t),rr*1.05*math.sin(t),.135),(.055,.055,.055),gm_[i%len(gm_)],par,seg=20)
def crownicon_(on):
    e=empty((.4,0,-.62),.60,(.22,0,np.pi/10*3));m=GOLD() if on else M_('go','#4a5470',.7);g=[M_('gem1','#b85a62',.2,coat=1),M_('gem2','#5f86b8',.2,coat=1)] if on else [M_('go2','#5b6684',.7)];crownm(e,m,g,h=.55)
# ---------- 고양이
def cat_(pose):
    """왼쪽을 본다. 바닥 z=-1, 몸은 0~2 칸"""
    cb,cd,cw=[np.array(lin(h)[:3]) for h in ('#979cb0','#646980','#f3f1f8')];m=_mc.setdefault('cat',mat('cat',rough=.8,sheen=.5,attr='Col') if 'cat' not in _mc else None);an=pose=='angry';L0=1.9 if an else 1.
    def cf(D,st=11,belly=True,face=False):
        s=ss(.30,.60,np.sin(D[:,0]*st+D[:,2]*2.5))*ss(-.05,.25,D[:,2]);c=cb+(cd-cb)*s[:,None]
        if belly:w=ss(-.05,-.45,D[:,2])*ss(.1,-.5,D[:,1]);c=c+(cw-c)*w[:,None]
        if face:w=np.exp(-((D[:,0]/.42)**2+((D[:,2]+.38)/.34)**2))*ss(.1,-.5,D[:,1]);c=c+(cw-c)*ss(.3,.7,w)[:,None]
        return c
    def fb(loc,s,n,par=None,rot=(0,0,0),ln=1.,back=0,**k):
        g=empty(loc,1,rot,par);bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=4,radius=1);D=np.array([v.co for v in bm.verts]);me=bpy.data.meshes.new('c');bm.to_mesh(me);bm.free();me.polygons.foreach_set('use_smooth',[True]*len(me.polygons));at_=me.color_attributes.new('Col','FLOAT_COLOR','POINT');at_.data.foreach_set('color',np.c_[cf(D,**k),np.ones(len(D))].astype(np.float32).ravel());me.materials.append(m);o=bpy.data.objects.new('c',me);col.objects.link(o);o.scale=s;o.parent=g
        D=unit(rng.normal(size=(n,3)))
        if k.get('face'):  # 눈·입 둘레에는 털을 심지 않는다
            q=D*np.array(s);D=D[~((D[:,1]<-.2)&((np.hypot(np.abs(q[:,0])-.175,q[:,2]-.075)<(.122 if pose!='sleep' else 0))|((pose=='sleep')&(np.abs(q[:,2]-.0)<.045)&(np.abs(np.abs(q[:,0])-.175)<.10))|(np.hypot(q[:,0],q[:,2]+.15)<.125)))];n=len(D)
        Nn=unit(D/np.array(s));d=unit(Nn*(.5 if not an else .9)+rng.normal(size=(n,3))*.16+np.array([.35*back,.1,-.45]));hair(D*np.array(s),d,(.05+.03*rng.random(n))*ln*L0,.0066,cf(D,**k)*(.8+.4*rng.random(n))[:,None],m,g);return g
    def tube_(Q,r0,r1,n=2600,ln=1.,par=None):
        Q=curve(Q,40);R=np.linspace(r0,r1,40);V,F=sweep(Q,R,18,up=(0,1,.02),cap=True);tl=np.clip(cb*.9,0,1);o=obj('tl',V,F,M_('catl','#888da2',.8,sheen=.5),True);o.parent=par;T=unit(np.gradient(Q,axis=0));i=rng.random(n)*39;k=i.astype(int);f=(i-k)[:,None];Pc=Q[k]*(1-f)+Q[k+1]*f;d=rng.normal(size=(n,3));d-=(d*T[k]).sum(1)[:,None]*T[k];d=unit(d);s=(np.sin(i*.95)>.35)[:,None];hair(Pc+d*R[k][:,None],unit(d*(.6 if not an else 1.1)+T[k]*.8),(.05+.03*rng.random(n))*ln,.0066,(cb+(cd-cb)*s)*(.8+.4*rng.random(n))[:,None],m,par,.1)
    def leg(a,b,r=.12,paw=True):
        a,b=np.array(a,float),np.array(b,float);capsule(a,b,r,r*.72,M_('catl','#888da2',.8,sheen=.5));n=1100;t=rng.random(n)[:,None];d=rng.normal(size=(n,3));u=(b-a)/np.linalg.norm(b-a);d-=(d@u)[:,None]*u;d=unit(d);hair(a+(b-a)*t+d*(r*(1-.28*t)),unit(d*.5+u*.8),.045+.02*rng.random(n),.0064,cb*(.8+.4*rng.random(n))[:,None],m,None,.05)
        if paw:sph(b+np.array([-.035,-.02,-.01]),(.115,.115,.080),M_('paw','#eeecf5',.8,sheen=.5))
    def head(loc,yaw=0,pitch=0,roll=0,eyes='open',ear=0,mth='w',look=(0,0)):
        h=empty(loc,1,(pitch,roll,yaw));fb((0,0,0),(.46,.38,.40),8500,h,ln=.62 if an else 1.,st=9,belly=False,face=True)
        for q in (-1,1):
            g=empty((q*.27,.02,.25),1,(-.1+ear*.2,q*(.10+ear*.85),0),h);V=[(-.15,0,0),(.15,0,0),(0,0,.34),(0,.14,.04)];bev(P(obj('ear',V,[(0,1,2),(0,2,3),(1,3,2),(0,3,1)],M_('catl','#888da2',.8,sheen=.5)),g),.035,4);V=[(-.085,-.032,.05),(.085,-.032,.05),(0,-.032,.24),(0,.02,.06)];bev(P(obj('eari',V,[(0,1,2),(0,2,3),(1,3,2),(0,3,1)],pink),g),.02,3)
            x=q*.175
            if eyes=='shut':a=np.linspace(.1,np.pi-.1,12);pipe([(x+.085*math.cos(t),-.375,.03-.055*math.sin(t)) for t in a],.016,M_('ink','#2a1712',.35,coat=.4),h,8)
            else:
                sph((x,-.345,.06),(.112,.055,.105 if eyes!='slit' else .095),M_('cey','#dcc25a',.18,coat=1,emit=.12),h);sph((x+look[0],-.383,.06+look[1]),(.045 if eyes=='open' else .022,.022,.078),black,h);sph((x+look[0]-.025,-.402,.095),.015,white,h,seg=12)
                if eyes=='slit':g=empty((x,-.395,.145),1,(0,q*-.42,0),h);sph((0,0,0),(.135,.045,.040),M_('catd','#555a70',.85),g)
            sph((q*.070,-.375,-.105),(.082,.055,.060),M_('mz','#f6f4fa',.75),h)
            for k in (-1,0,1):pipe([(q*.12,-.40,-.10+.02*k),(q*.32,-.42,-.09+.055*k),(q*.50,-.38,-.10+.09*k)],.0050,M_('wh','#e9e8f2',.5),h,6,n=10)
        sph((0,-.425,-.055),(.042,.028,.028),pink,h)
        if mth=='open':
            sph((0,-.372,-.205),(.090,.050,.095),mouth,h);sph((0,-.402,-.250),(.055,.030,.040),pink,h)
            for q in (-1,1):lathe([(.001,-.062),(.020,0),(.001,.01)],tooth,h,(q*.052,-.415,-.145),seg=12)
        return h
    if pose=='sit':
        fb((1.15,-.38,-.58),(.78,.42,.42),9000);leg((.72,-.62,-.72),(.52,-.80,-.93),.12);leg((.98,-.66,-.74),(.80,-.86,-.93),.12);head((.65,-.62,-.14));tube_([(1.80,-.40,-.72),(2.06,-.40,-.50),(1.98,-.40,-.22),(1.82,-.40,.10)],.105,.075)
    elif pose=='look':
        fb((1.22,-.36,-.60),(.72,.40,.38),9000,rot=(0,-.10,0));leg((.72,-.60,-.74),(.40,-.78,-.93),.12);leg((.98,-.64,-.76),(.66,-.86,-.93),.12);head((.55,-.60,-.36),-.62,.05,0,'open',.12,'w',(-.030,.0));tube_([(1.82,-.36,-.55),(2.08,-.36,-.20),(1.88,-.36,.05),(2.02,-.36,.30)],.105,.075)
    elif pose=='angry':
        fb((1.12,-.36,-.44),(.68,.38,.40),10000,st=10);fb((1.12,-.34,-.24),(.44,.34,.32),5000);leg((.68,-.55,-.62),(.55,-.70,-.93),.12);leg((.86,-.60,-.62),(.80,-.84,-.93),.12);leg((1.50,-.50,-.62),(1.56,-.60,-.93),.13);head((.56,-.62,-.24),-.40,.08,0,'slit',1.,'open',(-.018,0));tube_([(1.66,-.34,-.40),(1.92,-.34,-.15),(1.90,-.34,.20),(1.76,-.34,.48)],.13,.10,5200,2.1)
    elif pose=='sleep':
        fb((1.15,-.36,-.62),(.80,.44,.38),9500);leg((.90,-.72,-.86),(.62,-.86,-.94),.10);head((.58,-.64,-.60),-.12,.10,-.10,'shut',.1);tube_([(1.86,-.40,-.80),(1.70,-.80,-.90),(1.25,-.92,-.90),(.98,-.94,-.90)],.105,.085)
    else:
        f=int(pose[3:]);fr,hd,bz,tl=[((-.52,-.66),(.50,-.62),-.52,0.),((-.10,-.92),(.18,-.92),-.50,.10),((.34,-.76),(-.46,-.74),-.42,.22),((-.30,-.80),(-.10,-.94),-.46,.10)][f];ln=[.84,.72,.62,.74][f]
        fb((1.10,-.36,bz),(ln,.33,.32),9000,rot=(0,[.0,.05,0,-.08][f],0),back=1);xa,xb=1.10-ln*.62,1.10+ln*.62
        for q,dx in ((-.08,.10),(.0,-.06)):leg((xa,-.52-q*2,bz-.12),(xa+fr[0]+dx,-.56-q*3,max(-.94,fr[1])),.115);leg((xb,-.50-q*2,bz-.10),(xb+hd[0]+dx,-.54-q*3,max(-.94,hd[1])),.135)
        head((1.10-ln-.02,-.56,bz+.18),-.70,.06,0,'open',.65,'open' if f%2==0 else 'w',(-.02,0));tube_([(1.10+ln-.05,-.34,bz+.06),(1.10+ln+.25,-.34,bz+.22+tl),(1.10+ln+.50,-.34,bz+.14-tl),(1.10+ln+.72,-.34,bz+.26)],.115,.075,3600,1.4)
# ---------- 집·틀·투입구
RC={'none':'#8d94ad','red':'#cb4b42','blue':'#4d7fc4'}
def house_():
    """2칸 폭. 앵커 = 판 바닥선의 왼쪽 끝"""
    hw=woodf('hw','#f6e2bf','#e3c797','#c09c66',50);o=block([(0,0)],hw,.05);o.scale=(1.86,1.0,1.42);o.location=(.07,0,-1.98+1.42)
    a=np.linspace(0,np.pi,28);Q=[(1.58,-1.955)]+[(1+.58*math.cos(t),-1.42+.50*math.sin(t)) for t in a]+[(.42,-1.955)];obj('dr',[(x,-.505,z) for x,z in Q],[tuple(range(len(Q)))],M_('dk','#33263a',.85));V,F=sweep(np.array([(x,-.50,z) for x,z in Q]),.040,12,up=(0,1,0),cap=True);obj('dt',V,F,woodf('ht','#e9cfa4','#cfae7c','#a98455',52),True)
    for x in (.24,1.76):sph((x,-.50,-.95),(.030,.018,.030),GOLDD(),None,seg=16)
def roof_(c):
    def rf(x0,x1,m):
        T=lambda x:1+(x-1)*.72;V=[(x0,-.72,-.62),(x1,-.72,-.62),(x1,.5,-.62),(x0,.5,-.62),(T(x0),-.72,-.12),(T(x1),-.72,-.12),(T(x1),.5,-.12),(T(x0),.5,-.12)];return bev(obj('rf',V,[(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7),(0,3,2,1)],m),.07 if x1-x0>1.5 else .05,4)
    M2={k:M_('rf'+k,h,.38,coat=.45) for k,h in RC.items()}
    if c=='mix':rf(0,1.0,M2['red']);rf(1.0,2,M2['blue'])
    else:rf(0,2,M2[c])
    # 기와 줄과 둥근 창
    for z in (-.30,-.46):
        w=.72+.28*(-.12-z)/.5
        for i in range(8):
            a,b=1-w+.05+(2*w-.1)*i/8,1-w+.05+(2*w-.1)*(i+1)/8;mm=M2[('red' if (a+b)/2<1 else 'blue') if c=='mix' else c];pipe([(a+(b-a)*t,-.722,z-.030*math.sin(np.pi*t)) for t in np.linspace(0,1,9)],.014,mm,None,8)
def frame_(p):
    if p=='post':box(0,.58,-.95,.7,-17.,0,woodf('fr2','#f3e2c2','#e0c597','#bf9c69',78,2),.10)
    elif p=='bar':box(0,14,-1.0,.7,-.58,0,woodf('fr','#f3e2c2','#e0c597','#bf9c69',77),.10)
    else:box(-1,15,-.42,.7,-.09,0,woodf('fr','#f3e2c2','#e0c597','#bf9c69',79),.03)
def hopper_(on):
    e=empty((.5,-.1,-1));w=woodf('hp','#f3e2c2','#e0c597','#bf9c69',61);st=M_('hs1','#e2a94c',.36,coat=.5) if on else M_('hs0','#8d94ad',.45,coat=.3)
    lathe([(.385,0),(.385,.20),(.40,.26),(.52,.52),(.545,.56),(.52,.60),(.46,.58),(.36,.26),(.001,.20)],w,e,seg=72);ringm=GOLD() if on else GOLDD()
    for r,z,t in ((.535,.575,.045),(.395,.215,.034)):a=np.linspace(0,2*np.pi,97);V,F=sweep(np.stack([r*np.cos(a),r*np.sin(a),np.full(97,z)],1),t,14,up=(0,0,1));P(obj('r',V,F,ringm,True),e)
    lathe([(.392,.02),(.402,.03),(.402,.15),(.392,.16)],st,e,seg=72);y=-.47;m=M_('hl1','#ffe3a0',.3,emit=1.) if on else M_('hl0','#5b6076',.5)
    V=[(-.10,y,.44),(.10,y,.44),(0,y+.06,.31),(-.10,y+.06,.45),(.10,y+.06,.45),(0,y+.12,.31)];bev(P(obj('a',V,[(2,1,0),(3,4,5),(0,1,4,3),(1,2,5,4),(2,0,3,5)],m),e),.018,3)
# ---------- 모자 (햄스터 로컬 좌표. 머리 꼭대기 z=.95, 귀는 x=±.62)
def hat_(h,e):
    H=lambda z=.80,tilt=.10,x=0:empty((x,0,z),1,(tilt,0,0),e);knit=lambda n,c:M_(n,c,.9,sheen=.6,bump=(9,1.,.4));dome=lambda R,h_,n=10:[(R*math.cos(t),h_*math.sin(t)) for t in np.linspace(0,np.pi/2-.001,n)]
    if h=='cap':
        g=H(.70);g.scale=(1.24,1.20,1.05);c=M_('capm','#5f9c93',.7,sheen=.3);lathe([(.60,-.04),(.61,.02)]+dome(.61,.44)[1:],c,g);sph((0,0,.45),(.06,.06,.035),CREAM(),g,seg=20)
        V=[];n=28;U=np.linspace(0,np.pi,n)
        for k,(r1,z) in enumerate(((.55,.03),(.80,.02),(.98,-.03),(1.10,-.09))):
            for t in U:V.append((r1*.62*math.cos(t) if k else .58*math.cos(t),-(.12+(r1-.50)*1.35*math.sin(t)+.42*math.sin(t)),z-.05*abs(math.cos(t))**2))
        o=P(obj('br',V,[(i*n+j,i*n+j+1,(i+1)*n+j+1,(i+1)*n+j) for i in range(3) for j in range(n-1)],M_('capb','#437a72',.7,sheen=.3),True),g);s=o.modifiers.new('s','SOLIDIFY');s.thickness=.05;sph((0,-.585,.17),(.115,.03,.105),CREAM(),g,(-.25,0,0),24)
    elif h=='crown':crownm(empty((0,-.02,.80),.98,(.14,0,.0),e),GOLD(),[M_('gem1','#b85a62',.2,coat=1),M_('gem2','#5f86b8',.2,coat=1),M_('gem3','#6aa67c',.2,coat=1)],h=.46)
    elif h=='beanie':
        g=H(.70);R=lambda q,t:(q[0]*(1+.022*math.cos(26*t)),q[1]*(1+.022*math.cos(26*t)),q[2]);lathe(dome(.64,.58,14),knit('bn','#8a78b8'),g,fn=R,seg=208);lathe([(.62,-.06),(.70,-.04),(.725,.05),(.70,.15),(.62,.17)],knit('bn2','#e6d9be'),g,fn=R,seg=208);n=2600;d=unit(rng.normal(size=(n,3)));sph((0,0,.64),.13,M_('pom','#e6d9be',.9),g);hair(d*.12+np.array([0,0,.64]),unit(d+rng.normal(size=(n,3))*.25),.07+.05*rng.random(n),.012,np.array(lin('#ece0c6')[:3])*(.75+.4*rng.random(n))[:,None],fur,g,.05)
    elif h=='straw':
        g=H(.875,.10);m=M_('st','#efd9a4',.8,bump=(16,.35,.6));lathe([(.62,.0),(.63,.10),(.60,.30),(.53,.37),(.30,.41),(.001,.42)],m,g);lathe([(.55,.03),(.78,.015),(1.0,-.02),(1.09,-.01),(1.10,.015),(1.08,.03),(1.0,.02),(.78,.055),(.55,.07)],m,g,fn=lambda q,t:(q[0],q[1],q[2]+.035*math.sin(3*t)*(np.hypot(q[0],q[1])>.8)));lathe([(.635,.04),(.652,.06),(.648,.16),(.625,.18)],M_('stb','#8a6a9c',.6),g)
    elif h=='chef':
        g=H(.76);m=M_('chf','#f1eee8',.8,sheen=.3,sss=.1);lathe([(.50,-.05),(.53,-.03),(.53,.26),(.50,.29)],m,g)
        for i in range(8):a=i*np.pi/4;sph((.36*math.cos(a),.36*math.sin(a),.46),(.27,.27,.23),m,g,seg=32)
        sph((0,0,.58),(.42,.42,.24),m,g)
    elif h=='flower':
        g=empty((-.40,-.40,.80),1,(.42,-.18,.0),e);m=M_('ptl','#f3eee4',.6,sss=.15);sph((0,-.06,0),(.115,.07,.115),M_('fc','#dba940',.7),g)
        for i in range(8):a=i*np.pi/4;sph((.215*math.cos(a),0,.215*math.sin(a)),(.155,.045,.095),m,g,(0,-a,0),24)
        for a in (3.6,4.5):sph((.33*math.cos(a),.05,.33*math.sin(a)),(.20,.03,.085),M_('lf','#7ba56c',.6),g,(0,-a,0),24)
    elif h=='party':
        g=H(.84,.08);c1,c2=M_('pt1','#6fa7ba',.5,coat=.3),M_('pt2','#eedfb8',.5,coat=.3);n=10
        for i in range(n):a,b=i/n,(i+1)/n;lathe([(.42*(1-a)+.01,.92*a),(.42*(1-b)+.01,.92*b)],c1 if i%2 else c2,g,seg=48)
        k=1800;d=unit(rng.normal(size=(k,3)));sph((0,0,.95),.09,M_('pp','#d98a8a',.9),g);hair(d*.08+np.array([0,0,.95]),d,.07+.03*rng.random(k),.012,np.array(lin('#dd9090')[:3])*(.75+.4*rng.random(k))[:,None],fur,g,.05)
    elif h=='wizard':
        g=H(.885,.09);m=M_('wz','#564a86',.75,sheen=.5);pr=[(1.0,-.015),(1.02,.0),(1.0,.02),(.64,.06),(.58,.12),(.42,.42),(.26,.74),(.12,1.02),(.05,1.18),(.001,1.22)];lathe(pr,m,g,fn=lambda q,t:(q[0]+.20*max(0,q[2]-.45)**1.6,q[1],q[2]+.03*math.sin(2*t)*(np.hypot(q[0],q[1])>.6)));lathe([(.610,.07),(.635,.09),(.595,.17),(.570,.18)],GOLD(),g)
        for x,z,s in ((-.12,.42,.085),(.13,.66,.065),(.16,.32,.05)):
            r=np.interp(z,[.12,.42,.74,1.02],[.58,.42,.26,.12]);st=[(x+(s if i%2==0 else s*.45)*math.sin(i*np.pi/5),-math.sqrt(max(.01,r*r-x*x))-.02,z+(s if i%2==0 else s*.45)*math.cos(i*np.pi/5)) for i in range(10)];o=P(obj('st',st,[tuple(range(10))],M_('star','#ead28a',.4,emit=.15)),g);s_=o.modifiers.new('s','SOLIDIFY');s_.thickness=.03;s_.offset=0
    elif h=='headphones':
        c=M_('hp1','#d9857a',.4,coat=.5);k=M_('hp2','#4d5268',.5,coat=.3);a=np.linspace(-.02*np.pi,1.02*np.pi,60);Q=np.stack([1.06*np.cos(a),np.full(60,-.16),.10+1.0*np.sin(a)],1);V,F=sweep(Q,.055,16,up=(0,1,0),ry=.10,cap=True);P(obj('bd',V,F,k,True),e);Q2=Q[16:44]*np.array([1.035,1,1.035]);V,F=sweep(Q2,.045,14,up=(0,1,0),ry=.105,cap=True);P(obj('bd2',V,F,c,True),e)
        for q in (-1,1):g=empty((q*1.03,-.16,.10),1,(0,q*np.pi/2,0),e);lathe([(.001,.16),(.17,.155),(.23,.12),(.25,.04),(.25,-.02)],c,g);lathe([(.25,-.02),(.29,-.04),(.29,-.12),(.24,-.16),(.001,-.16)],k,g)
    elif h=='acorn':
        g=H(.72);m=M_('ac','#8d6542',.75);lathe([(.55,-.05),(.66,-.03),(.68,.03),(.66,.10)]+[(.66*math.cos(t),.10+.36*math.sin(t)) for t in np.linspace(.1,np.pi/2-.001,9)],m,g)
        for i in range(7):
            t=.12+i*.21;R,z=.665*math.cos(t),.10+.37*math.sin(t);n=max(5,round(R*30))
            for j in range(n):a=2*np.pi*(j+.5*(i%2))/n;sph((R*math.cos(a),R*math.sin(a),z),(.085,.085,.055),M_('ac2','#a67a50' if i%2 else '#9a6f48',.7),g,(0,0,a),12)
        pipe([(0,0,.44),(.02,0,.56),(.09,0,.66)],np.linspace(.055,.042,16),M_('acs','#6a4a30',.8),g,12,n=16)
# ---------- 제목
def title_():
    import cv2
    from PIL import Image,ImageDraw,ImageFont
    iv=mat('title',lin('#fff0d0'),.34,coat=.5,emit=.16);br=mat('tb',lin('#c97745'),.42,coat=.4);dk=mat('td',lin('#3a241e'),.6);e=empty((0,0,0),1,(0,-.05,0))
    def layer(txt,dil,m,ex,bv,px=420,size=2.24):
        f=ImageFont.truetype(HERE+'/Jua.ttf',px);W=int(f.getlength(txt))+400;im=Image.new('L',(W,px*2),0);ImageDraw.Draw(im).text((200,200),txt,fill=255,font=f);k=np.array(im);u=size/px;d=int(dil/u)
        if d>0:
            k=cv2.dilate(k,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*d+1,2*d+1)));q=int((.05 if dil<.2 else .26)/u);k=cv2.morphologyEx(k,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*q+1,2*q+1)))
        cs,_=cv2.findContours((k>127).astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE);c=bpy.data.curves.new('t','CURVE');c.dimensions='2D';c.fill_mode='BOTH';c.extrude=ex;c.bevel_depth=bv;c.bevel_resolution=5;c.materials.append(m)
        for p in cs:
            p=p[:,0].astype(float)
            if len(p)<40:continue
            n=len(p);fr=np.fft.fftfreq(n);g=np.exp(-2*(np.pi*fr*4.5)**2);p=np.stack([np.fft.ifft(np.fft.fft(p[:,i])*g).real for i in (0,1)],1)[::4];sp=c.splines.new('POLY');sp.points.add(len(p)-1);sp.points.foreach_set('co',np.c_[(p[:,0]-200)*u,-(p[:,1]-200)*u,np.zeros(len(p)),np.ones(len(p))].ravel());sp.use_cyclic_u=True
        o=bpy.data.objects.new('t',c);col.objects.link(o);o.parent=e;return o
    for tx,x,z in (('Hamster',.35,-.35),('Runtime',.42,-2.12)):
        for m,dil,yy,ex,bv in ((iv,0,-.24,.08,.045),(br,.115,.03,.09,.05),(dk,.21,.27,.05,.03)):o=layer(tx,dil,m,ex,bv);o.location=(x,yy-(.04 if tx[0]=='R' else 0),z);o.rotation_euler=(np.pi/2,0,0)
