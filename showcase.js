// 游戏只发布战斗读数。布局、页面交互和能力检测都由网页维护。
(() => {
    'use strict';
    const byId = id => document.getElementById(id);
    const body = document.body;
    const stage = byId('stage'), side = byId('side'), architecture = byId('architecture');
    const touch = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
    const wechat = /MicroMessenger/i.test(navigator.userAgent);
    const canNetwork = window.isSecureContext && typeof window.WebSocket === 'function';

    const params = new URLSearchParams(location.search);
    let clean = params.get('mode') === 'game';
    let layout = '', mapTab = true, battle = false, immersive = false;
    let freeze, ready = false, booted = false;
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    const pressed = (id, active) => byId(id).setAttribute('aria-pressed',String(active));
    body.classList.toggle('touch',touch);
    byId('support').textContent = (wechat ? '微信内置浏览器 · ' : '') +
        (canNetwork ? '联网优先使用 WebTransport，连接失败时改用 WebSocket。'
            : '当前环境不支持安全联网。可登录后体验本地战斗。');
    byId('support').hidden = !wechat && canNetwork;

    function tabs() {
        const single = layout === 'side';
        byId('monitor').hidden = single && mapTab;
        architecture.hidden = single && !mapTab;
        pressed('liveTab',!mapTab);
        pressed('mapTab',mapTab);
    }
    function selectTab(map) {
        mapTab = map;
        side.scrollTop = 0;
        tabs();
    }
    byId('liveTab').onclick = () => selectTab(false);
    byId('mapTab').onclick = () => selectTab(true);
    byId('more').onclick = () => side.scrollIntoView({block:'start'});

    // 给游戏保留完整 16:9。宽屏两侧展示，普通桌面共用右栏，小窗口将详情排到画面下方。
    function resize() {
        const shell = getComputedStyle(byId('shell'));
        const width = document.documentElement.clientWidth - parseFloat(shell.paddingLeft) - parseFloat(shell.paddingRight);
        const height = innerHeight - parseFloat(shell.paddingTop) - parseFloat(shell.paddingBottom);
        const rail = Math.max(292,Math.min(404,Math.round(width * .192)));
        const gap = Math.min(22, Math.round(width * .009));
        const wide = width >= 1660 && width >= (height - 114)*16/9 + 2*rail;
        const next = width < 1200 || height < 640 ? 'stack' : wide ? 'wide' : 'side';
        if (next !== layout) {
            layout = body.dataset.layout = next;
            (layout === 'side' ? side : document.querySelector('main')).appendChild(architecture);
            tabs();
        }
        const stack = layout === 'stack';
        const rails = clean || stack ? 0 : layout === 'wide' ? 2 : 1;
        const landscapePad = touch && battle && matchMedia('(max-height:520px) and (orientation:landscape)').matches;
        const chrome = immersive ? 0 : stack ? document.querySelector('header').offsetHeight + (clean || !battle ? 0 : 42) : 114;
        const maxWidth = width - rails*(rail+gap) - (stack || immersive ? 0 : 32) - (landscapePad ? 222 : 0);
        const w = Math.max(1,Math.floor(Math.min(maxWidth,(height-chrome)*16/9)));
        body.style.setProperty('--rail',rail+'px');
        body.style.setProperty('--gap',gap+'px');
        // Creator 3.8.8 通过行内样式变化决定是否更新渲染缓冲区。仅改 CSS 变量会让旋转后的触点错位。
        byId('GameDiv').style.width=w+'px';
        byId('GameDiv').style.height=w*9/16+'px';
        body.style.setProperty('--gh',w*9/16+'px');
        // 移动端切换方向时，按钮仍在画布外。编辑框弹出期间避免强制改变滚动位置。
        stage.style.width = stack && (!ready || (touch && battle)) ? '100%' : w+'px';
    }
    window.addEventListener('resize',resize);
    function refit() {
        body.classList.toggle('clean',clean);
        body.classList.toggle('immersive',immersive);
        pressed('toggle',!clean);
        resize();
        // Cocos 的 SubFrame 监听 window.resize。仅切换页面布局时补发一次。
        if (booted) window.dispatchEvent(new Event('resize'));
    }
    function toggle() {
        if (immersive) return expand();
        clean = !clean;
        refit();
    }
    byId('toggle').onclick = toggle;
    let savedClean;
    function expand() {
        if (!immersive) savedClean = clean;
        immersive = !immersive;
        clean = immersive || savedClean;
        const button = byId('expand');
        (immersive ? body : byId('actions')).appendChild(button);
        button.title = immersive ? '退出沉浸模式' : '沉浸模式';
        button.setAttribute('aria-label', button.title);
        refit();
        window.scrollTo(0,0);
    }
    byId('expand').onclick = expand;
    byId('freeze').onclick = () => { if (freeze) freeze(); };
    // 点击外部按钮后把焦点还给游戏，避免空格闪避时再触发上一次按钮。
    document.addEventListener('click', event => {
        if (event.target.closest('button,summary') && ready) byId('GameCanvas').focus({preventScroll:true});
    });
    document.addEventListener('keydown',e => {
        if (e.code === 'Escape' && immersive) {
            e.stopImmediatePropagation();
            expand();
        }
    },true);

    const groups = [
        ['同步链路','Clock 同步方式','Transport 战斗传输','Latency RTT','Backlog 待推进','Gap 缺帧','Repair 补帧请求','Epoch 连接代次','Rx 接收','Tx 发送'],
        ['战斗判定','Identity 玩家','Position 世界坐标','Direction 输入方向','Skill 最近招式','Phase 当前动作','Duration 命中 / 总帧','LastHit 上次命中','Power 潮汐 / 回澜','Damage 伤害 / 受击','Guard 目标架势','Recovery 脱控恢复'],
        ['客户端表现','Players 在场玩家','P95 帧间隔 P95','Worst 最长帧','Extra 额外补步','Frame 渲染帧','Resolution 画布尺寸','Camera 镜头中心','Zoom 镜头倍率','Particles 水花 / 飘字']
    ];
    for (const [index,[title,...rows]] of groups.entries()) {
        const group = document.createElement(index ? 'details' : 'div');
        if (index) group.open = true;
        const heading = document.createElement(index ? 'summary' : 'h3');
        heading.textContent = title;
        group.appendChild(heading);
        for (const row of rows) {
            const [key,...words] = row.split(' ');
            const line = document.createElement('div');
            line.className = 'row';
            const name = document.createElement('span'), value = document.createElement('b');
            name.dataset.v = key+'Key';
            name.dataset.default = words.join(' ');
            value.dataset.v = key;
            line.append(name,value);
            group.appendChild(line);
        }
        if (index === 0) byId('readings').prepend(group);
        else byId('readings').appendChild(group);
    }
    const perf = byId('serverPerf');
    const costs = [['Last','最近'],['Avg','平均'],['P95','P95'],['P99','P99'],['Max','最大']];
    for (const [key,title] of costs) {
        const row = byId('perfRows').insertRow();
        set(row.insertCell(),title);
        row.insertCell().id = 'room'+key;
        row.insertCell().id = 'worker'+key;
    }
    const timingHistory = [];
    let lastSample, waitingSince, watching = false;
    function wantsTiming() {
        return battle && !clean && !document.hidden && !byId('monitor').hidden && !perf.hidden && perf.open;
    }
    function resetTiming() {
        lastSample = waitingSince = undefined;
        timingHistory.length = 0;
        perf.style.removeProperty('--load');
        byId('perfData').hidden = true;
        byId('perfNote').hidden = false;
        set(byId('perfState'),'等待采样');
        set(byId('perfNote'),'正在等待房间服的调度统计');
    }
    function serverTiming(sample,budget) {
        const now = performance.now();
        if (!sample) {
            const stale = !!lastSample;
            if (stale) resetTiming();
            waitingSince ??= now;
            if (stale || now-waitingSince > 3500) {
                set(byId('perfState'),stale ? '读数已过期' : '暂无数据');
                set(byId('perfNote'),'未收到调度统计，请确认房间服已开启监控。');
            }
            return;
        }
        if (lastSample === sample) return;
        lastSample = sample;
        waitingSince = undefined;
        byId('perfData').hidden = false;
        byId('perfNote').hidden = true;
        const ratio = sample.workerAvg * 100 / budget;
        const [state,color] = ratio > 100 ? ['超预算','#ff8289'] : ratio >= 75 ? ['接近上限','#ffab70'] :
            ratio >= 50 ? ['注意','var(--gold)'] : ['充足','var(--jade)'];
        perf.style.setProperty('--load',color);
        set(byId('perfState'),state);
        set(byId('perfHz'),sample.actualHz.toFixed(1)+' Hz');
        set(byId('perfSlot'),'Worker #'+sample.slot);
        set(byId('perfRooms'),'活跃房间 '+sample.activeRooms);
        set(byId('perfRatio'),ratio.toFixed(1)+'%');
        byId('perfMeter').firstElementChild.style.width = Math.min(100,ratio)+'%';
        set(byId('perfBudget'),'每轮预算 '+budget.toFixed(2)+' ms');
        for (const [key] of costs) {
            for (const source of ['room','worker']) set(byId(source+key),sample[source+key].toFixed(3));
        }
        set(byId('perfSlow'),sample.workerSlow+' 次');
        byId('perfSlow').classList.toggle('warn',sample.workerSlow > 0);
        set(byId('perfCatch'),sample.catchUpSteps+' 步');
        set(byId('perfDrop'),sample.droppedMs.toFixed(1)+' ms');
        // 使用收包时刻定位横轴，低频读数只画一次。丢包、冻结和隐藏期间不补造采样。
        timingHistory.push({at:now,room:sample.roomLast,worker:sample.workerLast});
        while (timingHistory[0].at <= now-10000) timingHistory.shift();
        const top = Math.max(.01,...timingHistory.map(p=>Math.max(p.room,p.worker))) * 1.1;
        for (const source of ['room','worker']) {
            const points = timingHistory.map(p => [269-(now-p.at)*268/10000,49-p[source]*46/top].join(','));
            byId(source+'Line').setAttribute('points',points.join(' '));
        }
        set(byId('perfScale'),'0 – '+top.toFixed(3)+' ms');
    }
    const fields = Array.from(document.querySelectorAll('[data-v]'));
    const status = Array.from(document.querySelectorAll('[data-status]'));
    const explanations = {
        '本地时钟':'登录后在浏览器内直接计算战斗，不向房间服发送操作。可暂停和继续。',
        '单人验算':'浏览器先执行操作，房间服用相同输入逐帧验算。对比本地 Tick 与已校验帧即可观察进度。',
        '帧同步':'每位玩家只发送自己的输入。房间服按帧汇集并广播，所有客户端按同一顺序推进战斗。'
    };
    function flow(mode,online,connected,problem,transport) {
        set(document.querySelector('.branches span:last-child'),connected && transport ? transport : '战斗通道');
        const active = (el,on) => el.classList.toggle('on',!!on);
        active(byId('cocos'),ready);
        active(byId('go'),online);
        active(document.querySelector('.branches span'),online);
        active(document.querySelector('.branches span:last-child'),connected);
        active(byId('room'),connected);
        active(byId('worker'),connected);
        byId('diagram').classList.toggle('active',connected);
        set(byId('mode'),mode || '链路示意');
        set(byId('summaryMode'),mode || '等待进入副本');
        set(byId('flowTitle'),problem || (mode ? '当前战斗' : '战斗如何同步'));
        set(byId('flow'),explanations[mode] || '登录和组队由 Go 处理。联网战斗时，客户端优先用 WebTransport 连接房间服，失败时改用 WebSocket。图中高亮表示当前使用的路径。');
    }
    let lastRoute = '';
    function update(v) {
        const hidden = v.Clock !== '帧同步';
        perf.hidden = hidden;
        for (const el of fields) set(el,v[el.dataset.v] || el.dataset.default || '—');
        const held = v.Hold === 'HOLD';
        const visible = !held && wantsTiming();
        if (visible !== watching) {
            watching = visible;
            if (!held) resetTiming();
            if (!visible) set(byId('perfState'),held ? '已冻结' : '已暂停');
        }
        const alive = !!v.Clock;
        byId('freeze').classList.toggle('held',held);
        for (const el of status) set(el,alive ? (held?'已冻结':'LIVE') : '等待战斗');
        set(byId('ping'),alive && v.Clock !== '本地时钟' ? v.Latency : '');
        if (!alive) return;
        const route = v.Clock + v.Timing + v.Business + v.Link + v.Transport;
        if (lastRoute === route) return;
        lastRoute = route;
        flow(v.Clock,v.Business==='已连接',v.Link==='active', v.Business==='恢复中' ? '业务连接恢复中' : '',v.Transport);
        set(byId('connection'),v.Timing);
    }
    function trend(frames,steps,ceiling) {
        for (const [id,data] of [['fpsLine',frames],['hzLine',steps]]) {
            const points = data.map((v,i) => [(20-data.length+i)*298/19+1,74-69*v/ceiling].join(','));
            byId(id).setAttribute('points',points.join(' '));
        }
        set(byId('ceiling'),frames.length ? '纵轴 0 – '+ceiling : '每 0.5 秒采样');
    }
    // 切入副本时场景已可见，但贴图和音频仍在加载。只统计已完成的请求，不猜测百分比。
    const loading = byId('battleLoading');
    let loadTimer, loadObserver;
    function showLoading() {
        if (!loading.hidden) return;
        const since = performance.now();
        let last = since, bytes = 0;
        const files = new Set();
        if (window.PerformanceObserver && PerformanceObserver.supportedEntryTypes?.includes('resource')) {
            loadObserver = new PerformanceObserver(list => {
                for (const entry of list.getEntries()) {
                    if (!entry.name.includes('/assets/') || !entry.name.includes('/native/') || files.has(entry.name)) continue;
                    files.add(entry.name);
                    bytes += entry.encodedBodySize || 0;
                    last = performance.now();
                }
            });
            loadObserver.observe({entryTypes:['resource']});
        }
        function render() {
            const now = performance.now();
            const size = bytes ? ' · ' + (bytes / 1048576).toFixed(1) + ' MiB' : '';
            const progress = files.size ? '已载入 ' + files.size + ' 个文件' + size : '正在载入场景';
            set(byId('loadStats'), progress + ' · ' + Math.floor((now - since) / 1000) + ' 秒');
            set(byId('loadTip'), now - last > 45000
                ? '较长时间没有新文件载入，请检查网络。大文件可能仍在下载。'
                : '首次进入需要下载贴图和音频，可能需要几分钟。');
        }
        loading.hidden = false;
        render();
        loadTimer = setInterval(render, 1000);
    }
    function hideLoading() {
        loading.hidden = true;
        clearInterval(loadTimer);
        loadObserver?.disconnect();
        loadObserver = undefined;
    }
    function login(phase) {
        if (!ready) {
            ready = true;
            body.classList.add('ready');
            byId('intro').hidden = true;
            refit();
        }
        if (phase === 'loading') showLoading();
        else hideLoading();
        const online = ['online','creating','entered','entering','loading'].includes(phase);
        const states = {idle:'等待登录',failed:'登录失败',online:'已登录',entered:'选择副本',loading:'载入场景'};
        set(byId('connection'),states[phase] || '正在连接');
        if (!battle) flow('',online,false);
    }
    function start(onFreeze,version) {
        hideLoading();
        freeze = onFreeze;
        battle = true;
        body.classList.add('battle');
        byId('freeze').disabled = false;
        byId('version').textContent = 'V'+version;
        selectTab(false);
        refit();
        window.scrollTo(0,0);
    }
    function end() {
        hideLoading();
        watching = false;
        resetTiming();
        freeze = undefined;
        battle = false;
        resetPad();
        lastRoute = '';
        body.classList.remove('battle');
        byId('freeze').disabled = true;
        update({Timing:'进入战斗后显示实时数据'});
        trend([],[],1);
        flow('',false,false);
        set(byId('connection'),'返回大厅');
        selectTab(true);
        refit();
    }
    const api = window.wfShowcase = { canNetwork, login, start, end, toggle, update, trend, wantsTiming, serverTiming };

    // 一个指针独占摇杆，另一个指针可持续普攻。滑出、切后台和转屏都释放输入。
    const stick = byId('stick'), skills = byId('skills');
    const fingers = new Map();
    let owner, x=0, y=0;
    function send(skill=0) {
        if (api.touch) api.touch(x,y,skill,Array.from(fingers.values()).some(b=>b.dataset.skill==='42'));
    }
    function move(e) {
        if (owner !== e.pointerId) return;
        const r = stick.getBoundingClientRect();
        const dx = (e.clientX-r.left)/r.width*2-1, dy = 1-(e.clientY-r.top)/r.height*2;
        const len = Math.hypot(dx,dy), scale = r.width*.3/Math.max(1,len);
        stick.firstElementChild.style.transform = 'translate('+dx*scale+'px,'+(-dy*scale)+'px)';
        x = len>.24 && Math.abs(dx)>=.4142*Math.abs(dy) ? Math.sign(dx) : 0;
        y = len>.24 && Math.abs(dy)>=.4142*Math.abs(dx) ? Math.sign(dy) : 0;
        send();
    }
    function release(id) {
        if(owner===id) {
            owner=undefined;
            x=y=0;
            stick.firstElementChild.style.transform='';
        } else if(fingers.has(id)) {
            fingers.get(id).classList.remove('active');
            fingers.delete(id);
        } else return;
        send();
    }
    function resetPad() {
        if (owner!==undefined) release(owner);
        for (const id of fingers.keys()) release(id);
    }
    stick.onpointerdown = e => {
        if (owner!==undefined) return;
        owner=e.pointerId;
        stick.setPointerCapture(owner);
        move(e);
    };
    stick.onpointermove=move;
    skills.onpointerdown=e=>{
        const b=e.target.closest('[data-skill]');
        if(!b || b.classList.contains('active')) return;
        b.setPointerCapture(e.pointerId);
        fingers.set(e.pointerId,b);
        b.classList.add('active');
        send(Number(b.dataset.skill));
    };
    for(const type of ['pointerup','pointercancel','lostpointercapture']) byId('pad').addEventListener(type,e=>release(e.pointerId));
    window.addEventListener('blur',resetPad);
    window.addEventListener('orientationchange',resetPad);
    document.addEventListener('visibilitychange',resetPad);

    // 手机首次打开只展示实机预览，点击后再加载 Creator，避免占用首屏带宽。
    const play = byId('play'), advice = byId('advice');
    function unavailable() {
        if (ready) return;
        set(advice,'游戏暂时无法载入。请检查网络，或在电脑浏览器中打开此页面。');
        play.hidden=false;
        set(play,'重新加载');
        play.onclick=()=>location.reload();
    }
    async function boot() {
        if (booted) return;
        booted=true;
        play.hidden=true;
        set(advice,'正在加载游戏…');
        const timer=setTimeout(unavailable,30000);
        try {
            // 保持 Creator 生成的 polyfill、SystemJS、导入表和入口的执行顺序。
            for(const original of byId('bootstrap').content.querySelectorAll('script')) {
                const script=document.createElement('script');
                for (const attr of original.attributes) script.setAttribute(attr.name,attr.value);
                script.textContent=original.textContent;
                if (script.src && !script.type) {
                    await new Promise((resolve,reject)=>{
                        script.onload=resolve;
                        script.onerror=reject;
                        document.body.appendChild(script);
                    });
                } else document.body.appendChild(script);
            }
        } catch {
            clearTimeout(timer);
            unavailable();
        }
    }
    refit();
    end();
    set(byId('connection'),'准备中');
    let gl;
    try {
        const probe=document.createElement('canvas');
        gl=probe.getContext('webgl2') || probe.getContext('webgl');
        const ext=gl && gl.getExtension('WEBGL_lose_context');
        if(ext) ext.loseContext();
    } catch {}
    if (!gl || !window.WebSocket) {
        play.hidden=true;
        set(advice,'当前浏览器缺少 WebGL 或 WebSocket。可浏览技术架构，或在电脑上试玩。');
    } else if(touch && (wechat || innerWidth<1024)) {
        set(advice, (wechat?'微信浏览器 · ':'') + '建议横屏操作。'+(canNetwork?'':'当前仅支持本地战斗。'));
        play.onclick=boot;
    } else boot();
})();
