"""방 배경 4종. 16×9 단위, 가운데는 비우고 가장자리에만 소품. 다 그린 뒤 흐리고 밝기 차를 눌러 판이 앞에 서게 한다."""
def wallm(name,build,rough=.75,bump=None):
    """벽 재질: build(N,L,x,z,M) 이 색 출력을 돌려준다"""
    m=bpy.data.materials.new(name);m.use_nodes=True;N,L,b=nodes(m);b.inputs['Roughness'].default_value=rough;g=N.new('ShaderNodeNewGeometry');sx=N.new('ShaderNodeSeparateXYZ');L.new(g.outputs['Position'],sx.inputs[0])
    def M(op,a,bv=0.):
        n=N.new('ShaderNodeMath');n.operation=op
        for i,v in enumerate((a,bv)):
            if isinstance(v,(int,float)):n.inputs[i].default_value=v
            else:L.new(v,n.inputs[i])
        return n.outputs[0]
    def mix(f,a,c):
        n=N.new('ShaderNodeMixRGB');L.new(f,n.inputs[0])
        for i,v in ((1,a),(2,c)):
            if isinstance(v,str):n.inputs[i].default_value=lin(v)
            else:L.new(v,n.inputs[i])
        return n.outputs[0]
    o,h=build(M,mix,sx.outputs[0],sx.outputs[2]);L.new(o,b.inputs['Base Color'])
    if h:bumpn(N,L,b,[(h,.5,.05)])
    return m
def wall(m):obj('wl',[(-20,.6,-12),(20,.6,-12),(20,.6,12),(-20,.6,12)],[(0,1,2,3)],m)
def frac(M,v,s=1.):return M('SUBTRACT',M('FRACT',M('ADD',M('MULTIPLY',v,s),100.)),.5)
def leaf(x,z,a,l,w,m,y=-.3):
    """잎 한 장: 가운데가 접힌 물방울"""
    V=[];n=14
    for i in range(n+1):
        t=i/n;h=w*math.sin(np.pi*t**.75)*(1-.15*t);c=(l*t,-.25*l*t*t)
        for s in (-1,0,1):u,v=c[0],c[1]+s*h;V.append((x+u*math.cos(a)-v*math.sin(a),y-.10*abs(s)*h/w-.3*t*l*.4,z+u*math.sin(a)+v*math.cos(a)))
    o=obj('lf',V,[(i*3+j,i*3+j+1,(i+1)*3+j+1,(i+1)*3+j) for i in range(n) for j in range(2)],m,True);s=o.modifiers.new('s','SUBSURF');s.levels=s.render_levels=2
def jar(x,z,r,h,m,lid):lathe([(.001,0),(r*.9,0),(r,.06),(r,h*.8),(r*.75,h*.93),(r*.75,h)],m,None,(x,-.25,z));lathe([(.001,h+.16),(r*.80,h+.16),(r*.86,h+.12),(r*.86,h-.02)],lid,None,(x,-.25,z))
def pot(x,z,s=1.,c='#b98a70'):lathe([(.001,0),(.38,0),(.50,.62),(.57,.64),(.57,.82),(.48,.82),(.45,.7),(.001,.7)],M_('pot'+c,c,.8),None,(x,-.35,z),sc_=(s,s,s))
def room_(k):
    fw=wood('rf',*{'den':('#8d86a0','#756f8c','#5f5a78'),'night':('#5a5872','#4a4964','#3b3a54'),'garden':('#d9dccb','#c4c9b4','#a9b09a'),'kitchen':('#e2cfb0','#cfb791','#b59a74')}[k],5)
    if k=='den':
        wall(wallm('w',lambda M,mix,x,z:(mix(M('LESS_THAN',M('SQRT',M('ADD',M('POWER',M('ABSOLUTE',frac(M,x)),2.),M('POWER',M('ABSOLUTE',frac(M,z)),2.))),.055),'#43506f','#2f3a58'),None)))
        box(-8.4,-5.6,-.7,.6,1.55,1.75,fw,.05);jar(-7.5,1.75,.38,.95,M_('j1','#6b7797',.35,coat=.5),M_('j2','#a58f6d',.6));jar(-6.5,1.75,.30,.70,M_('j3','#7d7396',.35,coat=.5),M_('j2','#a58f6d',.6))
        for x,z,s,f in ((7.35,3.2,1.7,0),(6.35,2.05,1.15,2),(7.75,1.55,1.,1)):
            before=set(bpy.data.objects);gear_(f);E=[o for o in bpy.data.objects if o not in before and o.parent is None]
            for o in E:o.scale=(s,)*3;o.location=(x,-.1,z)
            for o in set(bpy.data.objects)-before:
                if o.type=='MESH':o.data.materials[0]=M_('rg','#7c7a8c',.5,metal=.2)
        box(-8.6,-5.4,-.9,.6,-4.8,-3.55,fw,.12);sph((-6.9,-.3,-3.1),(.62,.5,.55),M_('yarn','#8a6f86',.9,bump=(6,1.,1.)));box(6.1,8.6,-.9,.6,-4.8,-3.75,fw,.12)
        for i,c in enumerate(('#6f86a0','#9a7f8c','#7f9488')):box(6.6+i*.42,6.95+i*.42,-.6,.2,-3.75,-2.75-.18*(i%2),M_('bk%d'%i,c,.7),.04)
    elif k=='night':
        wall(wallm('w',lambda M,mix,x,z:(mix(M('GREATER_THAN',M('ABSOLUTE',frac(M,x,.8)),.485),'#3a4060','#2b304c'),M('MULTIPLY',M('ABSOLUTE',frac(M,x,.8)),1.))))
        for q in (-1,1):  # 지붕 서까래
            o=box(-3.6,3.6,-.9,.2,-.32,.32,fw,.06);o.location=(q*6.5,0,3.7);o.rotation_euler=(0,q*.62,0)
        cx,cz,R=5.95,1.45,1.25;lathe([(.001,0),(R,0)],M_('sky','#4f618f',.6,emit=.16),None,(cx,.50,cz),(np.pi/2,0,0));loop(R,.42,.16,fw,cx=cx,cz=cz);sph((cx+.30,.36,cz+.28),(.42,.03,.42),M_('moon','#f1e4bd',.6,emit=.55))
        for a,b,s in ((-.62,.42,.035),(-.35,-.45,.028),(.62,-.52,.030),(-.75,-.1,.022),(.05,.88,.024)):sph((cx+a,.40,cz+b),(s,.02,s),M_('stars','#e9e3cd',.5,emit=.7),seg=12)
        box(cx-.035,cx+.035,.28,.44,cz-R,cz+R,fw,.02);box(cx-R,cx+R,.28,.44,cz-.035,cz+.035,fw,.02)
        for x0,x1,z1,c in ((-8.6,-6.6,-2.6,'#5f5872'),(-6.7,-5.5,-3.5,'#6b5f74'),(6.3,8.6,-3.05,'#5f5872')):box(x0,x1,-.9,.3,-4.8,z1,M_('bx'+c,c,.8),.08);box((x0+x1)/2-.12,(x0+x1)/2+.12,-.93,.2,-4.8,z1+.01,M_('tp','#7d7488',.7),.02)
        jar(7.2,-3.05,.30,.62,M_('lamp','#c9a566',.4,emit=.35),M_('lc','#4d4a63',.5))
    elif k=='garden':
        wall(wallm('w',lambda M,mix,x,z:(mix(M('MAXIMUM',M('GREATER_THAN',M('ABSOLUTE',frac(M,x,.4)),.475),M('GREATER_THAN',M('ABSOLUTE',frac(M,M('ADD',z,1.2),.32)),.48)),'#a9c2ae','#cdd8c6'),None)))
        G=[M_('g%d'%i,c,.6,sheen=.2) for i,c in enumerate(('#7fa382','#6d9476','#94b08a'))];box(-8.6,-5.2,-1.0,.6,-4.8,-3.7,fw,.08);box(5.3,8.6,-1.0,.6,-4.8,-3.7,fw,.08);r=np.random.default_rng(3)
        for x,s,c in ((-7.3,1.25,'#b9937c'),(-5.95,.8,'#a9a48c'),(7.35,1.3,'#b9937c'),(6.05,.85,'#a9a48c')):
            pot(x,-3.7,s,c)
            for i in range(13):a=np.pi*(.08+.84*i/12)+r.uniform(-.08,.08);leaf(x,-3.7+.72*s,a,s*r.uniform(1.1,1.75),s*.20,G[i%3],-.4-.1*(i%3))
        for q in (-1,1):  # 위에서 늘어진 덩굴
            for j in range(4):
                x=q*(7.9-j*.62);n=5-j
                pipe([(x+.12*math.sin(i*.9),-.2,4.9-i*.42) for i in range(n+2)],.030,G[1],n=30)
                for i in range(n*2):leaf(x+.12*math.sin(i*.45),4.5-i*.21,(-.5 if i%2 else -2.6),.62,.17,G[(i+j)%3],-.25)
    else:
        def tile(M,mix,x,z):
            e=M('MAXIMUM',M('ABSOLUTE',frac(M,x,.8)),M('ABSOLUTE',frac(M,z,.8)));return mix(M('GREATER_THAN',e,.480),'#d9ccb3','#c3b498'),M('MULTIPLY',M('MINIMUM',M('SUBTRACT',.5,e),.05),-14.)
        wall(wallm('w',lambda M,mix,x,z:(tile(M,mix,x,z)[0],None),.45))
        T=[M_('t%d'%i,c,.35,coat=.5) for i,c in enumerate(('#a9b8b4','#c79f86','#b7a9bd','#d3b77f'))];box(-8.6,-5.5,-.7,.6,1.55,1.75,fw,.05);box(5.6,8.6,-.7,.6,1.15,1.35,fw,.05)
        jar(-7.6,1.75,.42,1.0,T[0],fw);jar(-6.55,1.75,.34,.75,T[3],fw)
        for x,t in ((6.3,T[1]),(7.45,T[2])):lathe([(.001,0),(.28,0),(.36,.10),(.40,.62),(.36,.62),(.33,.2)],t,None,(x,-.25,1.35));loop(.17,-.25,.055,t,cx=x+.46,cz=1.68)
        pipe([(-8.6,-.15,-.05),(-5.6,-.15,-.05)],.045,M_('rod','#a39a8c',.4,metal=.4))
        for i,x in enumerate((-7.9,-7.0,-6.1)):
            pipe([(x,-.2,-.05),(x,-.2,-1.25)],.055,fw,None,12)
            if i==0:sph((x,-.25,-1.55),(.30,.10,.38),T[1])
            elif i==1:lathe([(.40,0),(.36,-.18),(.2,-.33),(.001,-.38)],M_('rod','#a39a8c',.4,metal=.4),None,(x,-.25,-1.2))
            else:box(x-.24,x+.24,-.3,-.15,-1.95,-1.2,fw,.06)
        box(-9,9,-1.2,.6,-4.9,-4.0,fw,.08);jar(7.1,-4.0,.62,1.35,M_('cj','#b9c4bd',.3,coat=.6),T[1]);lathe([(.001,0),(.35,.02),(.75,.38),(.80,.55),(.74,.55),(.4,.12)],T[0],None,(-7.1,-.3,-4.0))
        for a,b in ((-.3,.55),(.15,.62),(.42,.5)):sph((-7.1+a,-.35,-4.0+b),(.27,.25,.26),M_('fr','#c58f72',.5,coat=.3),seg=24)
def rooms():
    """마무리: 가장자리 소품은 흐리게, 채도와 밝기 차는 평균 쪽으로 누른다. 원본은 raw-*.npy 에 남겨 색만 다시 고칠 수 있다"""
    import cv2
    # 노출, 대비, 채도, 밝기
    for k,(ex,cn,sa,ga) in {'den':(0,.72,.80,.86),'night':(0,.72,.74,.80),'garden':(-.25,.72,.95,.90),'kitchen':(-.30,.70,.92,.90)}.items():
        raw=f'{OUTD}/raw-{k}.npy'
        if not os.path.exists(raw) or 'room' in ARGS and '--force' in ARGS:
            clear();global rng;rng=np.random.default_rng(4);room_(k);rig(1.6,False);sc.view_settings.exposure=.18+ex;a,_,_=shoot((-8,-4.5,8,4.5),1,48,film=False);sc.view_settings.exposure=.18;np.save(raw,a[...,:3].astype(np.float32));print('[방]',k,flush=True)
        a=np.load(raw);y,x=np.mgrid[0:a.shape[0],0:a.shape[1]];e=np.clip((np.abs(x/a.shape[1]-.5)-.28)/.10,0,1)[...,None];a=cv2.GaussianBlur(a,(0,0),1.6)*(1-e)+cv2.GaussianBlur(a,(0,0),7.)*e;m=a.mean((0,1));a=m+(a-m)*cn;g=a.mean(2,keepdims=True);a=(g+(a-g)*sa)*ga+(np.random.default_rng(1).random(a.shape[:2])[...,None]-.5)/255;Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)).save(f'{OUTD}/room-{k}.png')
