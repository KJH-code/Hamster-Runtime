"""아틀라스 그림을 하나씩 Blender 로 렌더링한다. 이미 있는 것은 건너뛴다(이름별 캐시).

  python tools/art/render.py [이름 앞부분 ... | tube | room] [--force] [--list]

결과: $ART_OUT/sprites/<이름, / 는 __>.png + .json {ox, oy}. 다음은 pack.py.
"""
import sys,os,time,json
HERE=os.path.dirname(os.path.abspath(__file__));ARGS=sys.argv[1:];sys.argv=[__file__]
OUTD=os.environ.get('ART_OUT','/tmp/claude-0/s/624459800715/scratchpad/art');SPD=OUTD+'/sprites';os.makedirs(SPD,exist_ok=True)
for f in ('kit','models','gadgets','rooms','tubes'):
    if os.path.exists(f'{HERE}/{f}.py'):exec(compile(open(f'{HERE}/{f}.py',encoding='utf8').read(),f+'.py','exec'))
from PIL import Image
PX=128
def rig(far=1.,wall=True):
    """시안과 같은 조명. 그림의 가운데가 (0,0,0) 근처라고 보고 상대 위치로 둔다. far 를 키우면 긴 그림도 고르게 밝다"""
    def area(loc,size,pw,c_,g=True):
        l=bpy.data.lights.new('a','AREA');l.shape='DISK';l.size=size*far;l.energy=pw*far*far;l.color=c_;o=bpy.data.objects.new('a',l);col.objects.link(o);o.location=[v*far for v in loc];o.rotation_euler=(-Vector(loc)).to_track_quat('-Z','Y').to_euler();o.visible_glossy=g
    area((-10,-13,13),4,4200,(1,.90,.76));area((14,-12,4),6,1500,(.78,.86,1),False);area((0,-16,-7),8,900,(.95,.92,1),False)
    if wall:  # 벽이 되비추는 빛만 받고 화면에는 안 나온다
        o=obj('wall',[(-40,.72,-40),(40,.72,-40),(40,.72,40),(-40,.72,40)],[(0,1,2,3)],M_('wall','#43506f',.75));o.visible_camera=False
    w=bpy.data.worlds.get('w') or bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.42,.66,1);w.node_tree.nodes['Background'].inputs[1].default_value=.55
cam=bpy.data.cameras.new('c');CO=bpy.data.objects.new('c',cam);cam.type='ORTHO';cam.clip_end=200;CO.rotation_euler=(np.pi/2,0,0)
sc.render.engine='CYCLES';cy=sc.cycles;cy.device='CPU';cy.use_adaptive_sampling=True;cy.adaptive_threshold=.02;cy.use_denoising=True;cy.denoiser='OPENIMAGEDENOISE';cy.max_bounces=7;cy.transparent_max_bounces=20;cy.diffuse_bounces=2;cy.glossy_bounces=2;cy.caustics_reflective=False;cy.caustics_refractive=False;cy.sample_clamp_indirect=5
sc.view_settings.view_transform='AgX';sc.view_settings.look='AgX - Medium High Contrast';sc.view_settings.exposure=.18;sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA';sc.render.film_transparent=True;sc.render.threads_mode='FIXED';sc.render.threads=4
def clear():
    for c in (bpy.data.objects,bpy.data.meshes,bpy.data.curves,bpy.data.hair_curves,bpy.data.lights):
        for x in list(c):
            if x!=CO:c.remove(x)
def shoot(rect,ss_=2,spp=48,px=PX,film=True):
    """rect = (x0,z0,x1,z1) 칸 단위. 앵커 (0,0) 이 픽셀 경계에 오게 정수 px 로 맞춘다. 돌려주는 값: 프리멀티 RGBA float, ox, oy"""
    x0,z0,x1,z1=[int(round(v*px)) for v in rect];W,H=x1-x0,z1-z0;col.objects.link(CO) if CO.name not in col.objects else None;sc.camera=CO
    sc.render.resolution_x=W*ss_;sc.render.resolution_y=H*ss_;cam.ortho_scale=max(W,H)/px;cam.sensor_fit='AUTO';CO.location=((x0+x1)/2/px,-60,(z0+z1)/2/px);cy.samples=spp;sc.render.film_transparent=film;sc.render.filepath=OUTD+'/_tmp.png';bpy.ops.render.render(write_still=True)
    a=np.asarray(Image.open(OUTD+'/_tmp.png').convert('RGBA')).astype(np.float32)/255;a[...,:3]*=a[...,3:];a=a.reshape(H,ss_,W,ss_,4).mean((1,3));return a,-x0,z1
def save(name,a,ox,oy,crop=True):
    A=a[...,3];rgb=np.where(A[...,None]>1e-4,a[...,:3]/np.maximum(A[...,None],1e-4),0);im=np.clip(np.dstack([rgb,A])*255+.5,0,255).astype(np.uint8);im[im[...,3]<3]=0
    if crop:
        ys,xs=np.nonzero(im[...,3]>2);y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1;edge=[k for k,v in (('위',y0==0),('아래',y1==im.shape[0]),('왼쪽',x0==0),('오른쪽',x1==im.shape[1])) if v]
        if edge and not name.startswith('frame/'):print('  !! 잘림',name,edge,flush=True)
        im=im[y0:y1,x0:x1];ox-=x0;oy-=y0
    f=f"{SPD}/{name.replace('/','__')}";Image.fromarray(im).save(f+'.png');json.dump({'ox':int(ox),'oy':int(oy)},open(f+'.json','w'))
# ---------- 목록: 이름 → (만드는 함수, 화면 상자, 설정)
JOBS={};ALIAS={}
def job(name,fn,rect,**k):JOBS[name]=(fn,rect,k)
for sk in ('fixed','wood','felt','cookie','ice'):
    for l in LET:
        seen={}
        for r in range(4):
            cs=cells(l,r);w,h=max(x for x,_ in cs)+1,max(y for _,y in cs)+1;n=f'fixed/{l}/{r}' if sk=='fixed' else f'block/{sk}/{l}/{r}'
            if tuple(cs) in seen:ALIAS[n]=seen[tuple(cs)];continue
            seen[tuple(cs)]=n;job(n,lambda s=sk,l=l,r=r:piece(s,l,r),(-.06,-h-.06,w+.06,.06),off=(w/2,-h/2),spp=16)
for o in 'hv':job(f'ring/{o}',lambda o=o:ring_(o),(-.55,-.55,.55,.55))
for s in 'NESW':
    job(f'open/{s}',lambda s=s:open_(s),(-.6,-.6,.6,.6));job(f'plug/{s}',lambda s=s:plug_(s),(-.6,-.6,.6,.6))
    for p in (0,1):job(f'warp/{p}/{s}',lambda p=p,s=s:warp_(p,s),(-.2,-1.2,1.2,.2))
for f in range(8):
    job(f'gear/{f}',lambda f=f:gear_(f),(-.15,-1.15,1.15,.15));job(f'motor/cw/{f}',lambda f=f:gear_(f,1),(-.15,-1.15,1.15,.15));job(f'motor/ccw/{f}',lambda f=f:gear_(f,-1),(-.15,-1.15,1.15,.15))
job('elbow',elbow_,(-.1,-1.1,1.1,.1))
for c,n in enumerate(('red','blue')):
    for o in 'hv':job(f'door/{n}/{o}',lambda c=c,o=o:door_(c,o),(-.1,-1.1,1.1,.1))
job('sensor/up',lambda:sensor_(0),(-.1,-1.1,1.1,.1));job('sensor/down',lambda:sensor_(1),(-.1,-1.1,1.1,.1))
for f in range(4):job(f'tramp/{f}',lambda f=f:tramp_(f),(-.2,-1.1,1.2,.2))
job('cannon',cannon_,(-.1,-1.2,1.4,.2));job('seed',seed_,(-.1,-1.1,1.1,.1))
for p in ('sit','look','angry','sleep','run0','run1','run2','run3'):job(f'cat/{p}',lambda p=p:cat_(p),(-.8,-1.15,3.2,1.),off=(1,-.5))
POSES=['run%d'%i for i in range(6)]+['fall','climb','peek','idle','happy0','happy1','scared','dizzy','sleep']
for k in KIND:
    for c,n in enumerate(('red','blue')):
        for p in POSES:job(f'ham/{k}/{n}/{p}',lambda k=k,c=c,p=p:ham2(k,c,p),(-1.,-.75,1.,.75))
HATL=['cap','crown','beanie','straw','chef','flower','party','wizard','headphones','acorn']
def hatjob(h,v,**k):
    e=ham2('normal',0,'idle' if v=='front' else 'run0',**(k or dict(nh=5000)))
    for o in bpy.data.objects:o.is_holdout=True
    hat_(h,e)
for h in HATL:
    for v in ('run','front'):job(f'hat/{h}/{v}',lambda h=h,v=v:hatjob(h,v),(-.8,-.5,.8,1.))
# 옷장용: 같은 구도를 4배 크기로(한 칸 512px). 가까이 보이므로 털을 더 촘촘하고 가늘게
DR=dict(nh=34000,thick=.85,s=KIND['normal']['s']*4)
job('dress/ham',lambda:ham2('normal',0,'idle',**DR),(-2.2,-2,2.2,2),off=(0,0),spp=32)
for h in HATL:job(f'dress/hat/{h}',lambda h=h:hatjob(h,'front',**DR),(-2.6,-.8,2.6,3.8),off=(0,0),spp=32)
job('house/body',house_,(-.1,-2.1,2.1,.1),off=(1,-1),spp=24)
for c in ('none','red','blue','mix'):job(f'house/roof/{c}',lambda c=c:roof_(c),(-.1,-1.,2.1,.1),off=(1,-1))
job('frame/post',lambda:frame_('post'),(-.02,-16,.60,0),off=(.3,-8),far=8.,spp=40);job('frame/bar',lambda:frame_('bar'),(-.02,-.60,14.02,.02),off=(7,-.3),far=8.,spp=40);job('frame/shelf',lambda:frame_('shelf'),(0,-.11,14,.02),off=(7,0),far=8.,spp=40)
job('hopper/on',lambda:hopper_(1),(-.2,-1.1,1.2,.1));job('hopper/off',lambda:hopper_(0),(-.2,-1.1,1.2,.1))
for p in ('cheer','think','wow','sleep'):job(f'big/{p}',lambda p=p:ham2('normal',0,p,nh=60000,thick=.95,s=2.13),(-3.2,-2.7,3.2,2.9),height=640,anchor0=True,spp=40)
job('title',title_,(-.4,-5.2,9.8,2.2),off=(4,-1.5),anchor0=True,far=1.6,spp=40)
for i in (0,1):n='on' if i else 'off';job(f'crown/{n}',lambda i=i:crownicon_(i),(-.1,-.9,.9,.2),anchor0=True);job(f'seedicon/{n}',lambda i=i:seedicon_(i),(-.1,-.9,.9,.2),anchor0=True)
def render(name):
    global rng
    fn,rect,k=JOBS[name];clear();rng=np.random.default_rng(4);fn();ox,oz=k.get('off',(0,0) if rect[0]<-.5 else (.5,-.5))
    n0=set(bpy.data.objects);rig(k.get('far',1.))
    for o in set(bpy.data.objects)-n0:o.location.x+=ox;o.location.z+=oz
    a,x,y=shoot(rect,2,k.get('spp',48),k.get('px',PX))
    if 'height' in k:
        ys=np.nonzero(a[...,3].max(1)>.02)[0];s=k['height']/(ys[-1]-ys[0]+1);a=np.dstack([np.asarray(Image.fromarray(a[...,i]).resize((round(a.shape[1]*s),round(a.shape[0]*s)),Image.LANCZOS)) for i in range(4)]);a=np.clip(a,0,1);a[...,:3]=np.minimum(a[...,:3],a[...,3:])
    save(name,a,x,y)
    if k.get('anchor0'):json.dump({'ox':0,'oy':0},open(f"{SPD}/{name.replace('/','__')}.json",'w'))
if __name__=='__main__':
    json.dump(ALIAS,open(OUTD+'/alias.json','w'));pre=[a for a in ARGS if not a.startswith('--')];todo=[n for n in JOBS if not pre or any(n.startswith(p) or n==p for p in pre)]
    if '--list' in ARGS:print('\n'.join(todo),len(todo));sys.exit()
    if not pre or 'tube' in pre:tubes();print('[튜브 30장]',flush=True)
    if not pre or 'room' in pre:rooms()
    todo=[n for n in todo if '--force' in ARGS or not os.path.exists(f"{SPD}/{n.replace('/','__')}.json")];T=time.time()
    for i,n in enumerate(todo):
        t=time.time()
        try:render(n)
        except Exception as x:
            import traceback;traceback.print_exc();print('  !! 실패',n,flush=True);continue
        print(f'[{i+1}/{len(todo)}] {n} {time.time()-t:.1f}s (누적 {time.time()-T:.0f}s)',flush=True)
