// @vitest-environment happy-dom
//
// 两页互相走：地址必须把"我在编哪个工程 / 哪个 writer"一起带过去，
// 否则切过去是空工程，人会以为作品没了。这里只测地址的组法，真跳转靠浏览器实测。
import { afterEach, describe, expect, it } from 'vitest';
import { gotoPage, pageHrefOf, urlParamOf, gotoPaint, rememberSpot, takeSpot } from '../../host/nav.ts';
import { saveRoot, saveWriter, clearRoot } from '../../host/open-project.ts';
import { clearWriterAmbient } from '../support/writer';

const at = (url: string): void => {
  history.replaceState(null, '', url);
};

// 本文件的 `at()` 会往共享窗口里写 `?writer=`、`saveWriter()` 会写会话：
// `isolate:false` 下这些会漏给后面的文件，每个用例跑完清掉。
afterEach(() => {
  clearWriterAmbient();
});

describe('nav · 剪辑 ↔ 绘画 互相走', () => {
  it('从剪辑去绘画：换成绘画的 index.html，root 与 writer 一起带上', () => {
    at('/host/app/index.html?root=E%3A%2Fproj&writer=http%3A%2F%2F127.0.0.1%3A5180');
    const url = new URL(pageHrefOf('paint'));
    expect(url.pathname).toBe('/host/paint/index.html');
    expect(url.searchParams.get('root')).toBe('E:/proj');
    expect(url.searchParams.get('writer')).toBe('http://127.0.0.1:5180');
  });

  it('从绘画回剪辑：路的另一头同形', () => {
    at('/host/paint/index.html?root=E%3A%2Fproj&writer=http%3A%2F%2F127.0.0.1%3A5180');
    expect(new URL(pageHrefOf('app')).pathname).toBe('/host/app/index.html');
  });

  it('地址栏没写 root 时用会话里那份：页面内换过工程，切页不会退回旧工程', () => {
    at('/host/app/index.html');
    saveRoot('E:\\换过的工程');
    saveWriter('http://127.0.0.1:5181/');
    const url = new URL(pageHrefOf('paint'));
    expect(url.searchParams.get('root')).toBe('E:\\换过的工程');
    expect(url.searchParams.get('writer')).toBe('http://127.0.0.1:5181');
    clearRoot();
  });

  it('点了别的页再点地址栏参数：`proto` 只在给了值时出现，空值不写成 `?proto=`', () => {
    at('/host/app/index.html?root=E%3A%2Fproj');
    expect(new URL(pageHrefOf('paint', { proto: 'card' })).searchParams.get('proto')).toBe('card');
    for (const given of [null, '']) {
      expect(new URL(pageHrefOf('paint', { proto: given })).searchParams.has('proto')).toBe(false);
    }
  });

  it('`urlParamOf` 把空串当没写：`?proto=` 这种半截链接不算选中', () => {
    at('/host/paint/index.html?proto=card');
    expect(urlParamOf('proto')).toBe('card');
    at('/host/paint/index.html?proto=');
    expect(urlParamOf('proto')).toBeNull();
    at('/host/paint/index.html');
    expect(urlParamOf('proto')).toBeNull();
  });

  it('`gotoPage` 就是把地址换成那份（跳转只有这一条路，别处不自己拼 URL）', () => {
    at('/host/app/index.html?root=E%3A%2Fproj');
    gotoPage('paint', { proto: 'badge' });
    expect(location.pathname).toBe('/host/paint/index.html');
    expect(new URLSearchParams(location.search).get('proto')).toBe('badge');
    expect(new URLSearchParams(location.search).get('root')).toBe('E:/proj');
  });

  it('位置只记一次往返：`takeSpot` 读完就删，按 F5 不会再跳回老位置', () => {
    rememberSpot({ t: 4.2, id: 'A' });
    expect(takeSpot()).toEqual({ t: 4.2, id: 'A' });
    expect(takeSpot()).toBeNull();
  });

  it('会话里被手改成乱七八糟的值当没记：不抛、不跳', () => {
    sessionStorage.setItem('anim:jump-in', '{"t":"八秒"}');
    expect(takeSpot()).toBeNull();
    sessionStorage.setItem('anim:jump-in', 'not json');
    expect(takeSpot()).toBeNull();
  });

  it('剪辑跳绘画时位置与素材一起走：少一样，人回来都得自己找', () => {
    at('/host/app/index.html?root=E%3A%2Fproj');
    gotoPaint(7.5, 'A', 'card');
    expect(takeSpot()).toEqual({ t: 7.5, id: 'A' });
    const url = new URL(location.href);
    expect(url.pathname).toBe('/host/paint/index.html');
    expect(url.searchParams.get('proto')).toBe('card');
  });
});