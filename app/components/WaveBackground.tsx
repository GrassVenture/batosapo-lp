'use client';

import { useEffect, useRef } from 'react';
import { fragmentSource, vertexSource } from './wave-shader';

// 高精細な画面でも描く画素数を抑える。波はなだらかな絵なので、これ以上細かくしても見た目は変わらない。
const MAX_PIXEL_RATIO = 1.5;
// 登場の動きにかける秒数。
const INTRO_SECONDS = 1.8;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext) {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  return program;
}

// ページ全体の背景。画面に固定した canvas に、WebGL で波を描き続ける。
// WebGL が使えないときは、元の背景画像（静止画）に切り替える。
export default function WaveBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fallbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const fallback = fallbackRef.current;
    if (!canvas || !fallback) return;

    // 元の背景画像は 1.2MB あるので、WebGL が使えないときにだけ読み込む。
    const showStaticImage = () => {
      canvas.style.display = 'none';
      fallback.style.backgroundImage = 'url(/images/background.svg)';
    };

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      powerPreference: 'low-power',
    });
    const program = gl && createProgram(gl);
    if (!gl || !program) {
      showStaticImage();
      return;
    }

    // 画面全体を覆う三角形 1 枚。
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.useProgram(program);
    const position = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, 'uRes');
    const uTime = gl.getUniformLocation(program, 'uTime');
    const uMouse = gl.getUniformLocation(program, 'uMouse');
    const uScroll = gl.getUniformLocation(program, 'uScroll');
    const uIntro = gl.getUniformLocation(program, 'uIntro');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // ポインターとスクロールは、実際の値へ少しずつ近づけて、動きをなめらかにする。
    const target = { x: 0.5, y: 0.5, scroll: 0 };
    const current = { x: 0.5, y: 0.5, scroll: 0 };
    let frame = 0;
    let startedAt = 0;
    let lost = false;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };

    const draw = (seconds: number, intro: number) => {
      resize();
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, seconds);
      gl.uniform2f(uMouse, current.x, current.y);
      gl.uniform1f(uScroll, current.scroll);
      gl.uniform1f(uIntro, intro);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // 1 枚目が描けてから canvas を見せる。それまでは下の CSS の背景が見えている。
      canvas.style.opacity = '1';
    };

    // 動きを減らす設定のときに描く、止まった 1 枚。
    const drawStill = () => {
      current.scroll = target.scroll;
      draw(12, 1);
    };

    const loop = (now: number) => {
      if (!startedAt) startedAt = now;
      const elapsed = (now - startedAt) / 1000;
      current.x += (target.x - current.x) * 0.04;
      current.y += (target.y - current.y) * 0.04;
      current.scroll += (target.scroll - current.scroll) * 0.08;
      const p = Math.min(1, elapsed / INTRO_SECONDS);
      // 最初は速く、終わりはゆっくり止まる。
      draw(12 + elapsed, 1 - Math.pow(1 - p, 3));
      frame = requestAnimationFrame(loop);
    };

    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    // 見えていないタブでは止める。動きを減らす設定のときは 1 枚だけ描く。
    const start = () => {
      stop();
      if (lost || document.hidden) return;
      if (reducedMotion.matches) {
        drawStill();
      } else {
        frame = requestAnimationFrame(loop);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      target.x = event.clientX / window.innerWidth;
      target.y = event.clientY / window.innerHeight;
    };
    const onScroll = () => {
      target.scroll = window.scrollY / Math.max(1, window.innerHeight);
      if (reducedMotion.matches && !lost) drawStill();
    };
    const onResize = () => {
      if (reducedMotion.matches && !lost) drawStill();
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      stop();
      showStaticImage();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', start);
    reducedMotion.addEventListener('change', start);
    canvas.addEventListener('webglcontextlost', onContextLost);

    onScroll();
    start();

    return () => {
      stop();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', start);
      reducedMotion.removeEventListener('change', start);
      canvas.removeEventListener('webglcontextlost', onContextLost);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0">
      {/* canvas が描かれるまで、または WebGL も JavaScript も使えないときに見える背景。 */}
      <div ref={fallbackRef} className="wave-fallback absolute inset-0" />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-700" />
    </div>
  );
}
