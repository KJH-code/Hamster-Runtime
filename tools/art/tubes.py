"""튜브 홈(tube/back)과 유리(tube/front). render.py 와 같은 이름공간에서 실행된다.

칸마다 따로 렌더링하면 이웃 칸과 이음새가 생긴다. 그래서 같은 조명에서 우묵한 반구와 유리 반구를 한 번씩만
렌더링해 "면 방향 → 색" 표로 쓰고, 칸 그림은 중심선까지의 거리와 방향으로 그 표를 읽어 만든다.
변에서의 값이 거리에만 달려 있어서 어느 모양끼리 붙여도 정확히 이어진다."""
TR_,TG=.375,.350   # 홈 반지름, 유리 반지름 (mock.py 와 같다)
def matcaps():
    f=OUTD+'/matcap.npz'
    if os.path.exists(f) and '--matcap' not in ARGS:z=np.load(f);return z['bowl'],z['glass']
    clear();n=361;u=np.linspace(-2.2,2.2,n);X,Z=np.meshgrid(u,u);R=np.hypot(X,Z);Y=np.where(R<1,np.sqrt(np.clip(1-R*R,0,1)),0.);k=np.arange(n*n).reshape(n,n);F=np.stack([k[:-1,:-1],k[:-1,1:],k[1:,1:],k[1:,:-1]],-1).reshape(-1,4)
    obj('bowl',np.stack([X,Y,Z],-1).reshape(-1,3),F.tolist(),mat('bw',(.42,.42,.42,1),.7),True);rig(3.,False);a,_,_=shoot((-1.5,-1.5,1.5,1.5),2,200);flat=a[8:40,8:40,:3].mean((0,1));bowl=(a[...,:3]/flat)[64:320,64:320]
    clear();sph((0,0,0),1.,gm,seg=128);rig(3.,False);g,_,_=shoot((-1,-1,1,1),2,200);np.savez(f,bowl=bowl,glass=g);return bowl,g
def look(M,nx,nz):
    """매트캡에서 (nx,nz) 방향의 값을 부드럽게 읽는다"""
    h,w=M.shape[:2];x=np.clip((nx*.985+1)/2*w-.5,0,w-1.001);y=np.clip((1-nz*.985)/2*h-.5,0,h-1.001);i,j=y.astype(int),x.astype(int);a,b=(y-i)[...,None],(x-j)[...,None];return (M[i,j]*(1-b)+M[i,j+1]*b)*(1-a)+(M[i+1,j]*(1-b)+M[i+1,j+1]*b)*a
def field(mask,q=4):
    """칸 안 점마다 중심선까지의 거리 d 와 중심선에서 바깥으로 향하는 방향"""
    n=PX*q;u=(np.arange(n)+.5)/n-.5;X,Z=np.meshgrid(u,-u);arms=[s for b,s in ((1,'N'),(2,'E'),(4,'S'),(8,'W')) if mask&b]
    if mask in (3,6,12,9):  # 굽이: 반지름 .5 의 사분원
        cx=.5 if 'E' in arms else -.5;cz=.5 if 'N' in arms else -.5;r=np.hypot(X-cx,Z-cz);d=np.abs(r-.5);s=np.sign(r-.5)/np.maximum(r,1e-6);return d,(X-cx)*s,(Z-cz)*s
    def seg(ax,az):  # 칸 밖까지 뻗은 갈래
        t=np.clip(X*ax+Z*az,0,2);dx,dz=X-t*ax,Z-t*az;return np.hypot(dx,dz)
    if mask in (5,10):
        a=AX[arms[0]];d=np.abs(X*a[1]+Z*a[0]);return d,(X*abs(a[1]))/np.maximum(d,1e-6),(Z*abs(a[0]))/np.maximum(d,1e-6)
    # 마주 보는 갈래는 한 줄기로 잇고, 나머지는 만나는 골만 둥글게 더한다. 반대쪽 벽은 곧게 남는다
    if 'N' in arms and 'S' in arms:d,rest=np.abs(X),[s for s in arms if s in 'EW']
    elif 'E' in arms and 'W' in arms:d,rest=np.abs(Z),[s for s in arms if s in 'NS']
    else:d,rest=seg(*AX[arms[0]]),arms[1:]
    for s in rest:e=seg(*AX[s]);k=.16*ss(.05,.40,X*AX[s][0]+Z*AX[s][1])+1e-6;w=np.clip(k-np.abs(d-e),0,None)/k;d=np.minimum(d,e)-w*w*k*.25
    d=np.maximum(d,0);gz,gx=np.gradient(d,1/n);gz=-gz;g=np.maximum(np.hypot(gx,gz),1e-6);return d,gx/g,gz/g
def tubes():
    bowl,glass=matcaps();bowl=cv2_blur(bowl,3);q=4
    for mask in range(1,16):
        d,nx,nz=field(mask,q);aa=lambda e:np.clip((e-d)*PX*q/1.6+.5,0,1);down=lambda a:a.reshape(PX,q,PX,q,4).mean((1,3))
        # 홈: 평평한 나무에 대한 밝기 비율을 검정·크림 덧칠로 바꾼다
        t=np.clip(d/TR_,0,1);L=look(bowl,-nx*t,-nz*t).mean(-1);L=1+(L-1)*.95;L=L*(.72+.08*t**2)*(1-.22*np.exp(-((1-t)/.10)**2));al=np.clip(1-L,0,.86)*aa(TR_);lit=ss(.0,.022,TR_+.012-d)*0
        c=np.array([.010,.020,.060]);a=np.dstack([c[0]*al,c[1]*al,c[2]*al,al])
        # 홈 가장자리의 밝은 모따기: 빛을 마주 보는 아래·오른쪽
        rim=np.exp(-((d-TR_-.004)/.010)**2)*(.10+.34*np.clip(nx*.55-nz*.80,0,1));a=a+np.dstack([rim*1.,rim*.96,rim*.88,rim])*(1-a[...,3:]);save(f'tube/back/{mask}',down(a),0,0,False)
        # 유리: 렌더링한 유리 반구 + 왼쪽 위에서 비치는 창 모양 하이라이트
        t=np.clip(d/TG,0,.999);g=look(glass,nx*t,nz*t);A=np.clip(g[...,3],0,1)*.62;cg=g[...,:3]/np.maximum(g[...,3:],1e-3);cg=np.clip(cg*.75+np.array([.66,.74,.86])*.25,0,1)
        ul=np.clip((-nx+nz)/math.sqrt(2),-1,1);lr=-ul;w1=ss(.25,.62,ul);w2=ss(.35,.75,lr);hi=np.exp(-((t-.66)/.060)**4)*.62*w1+np.exp(-((t-.80)/.022)**2)*.30*w1+np.exp(-((t-.84)/.045)**2)*.22*w2;edge=np.exp(-((1-t)/.055)**2)*.42
        A=np.clip(A*ss(.55,1.,t)+.012,0,.75);A=np.maximum(A,edge);O=np.dstack([cg*A[...,None],A]);h3=np.clip(hi,0,.8);O=np.dstack([np.full_like(h3,.97)*h3,.985*h3,h3,h3])+O*(1-h3[...,None]);save(f'tube/front/{mask}',down(O*aa(TG+.010)[...,None]),0,0,False)
def cv2_blur(a,s):
    import cv2;return cv2.GaussianBlur(a.astype(np.float32),(0,0),s)
