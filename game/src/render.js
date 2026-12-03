// All drawing: the world (sea, grass, track, curbs, start line), the cars,
// particles, the HUD and the menu screens. The HUD is drawn on the canvas
// itself so a screenshot of the game shows the whole game, menus included.
import { CAR_LENGTH, CAR_WIDTH } from './car.js';
import { KMH, VIEW, WORLD } from './config.js';
import { formatGap, formatTime, gapToAhead, positionOf } from './race.js';

const SCALE = VIEW.width / WORLD.width;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const render = { buttons: [], ctx };

  /** Build a Path2D of the centreline. */
  function trackPath(track) {
    const p = new Path2D();
    const s = track.samples;
    p.moveTo(s[0].x, s[0].y);
    for (let i = 1; i < s.length; i += 1) p.lineTo(s[i].x, s[i].y);
    p.closePath();
    return p;
  }

  /** Offset polyline of the centreline by `off` pixels to one side. */
  function edgePath(track, off) {
    const p = new Path2D();
    const s = track.samples;
    for (let i = 0; i < s.length; i += 1) {
      const sm = s[i];
      const x = sm.x + -Math.sin(sm.angle) * off;
      const y = sm.y + Math.cos(sm.angle) * off;
      if (i === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
    p.closePath();
    return p;
  }

  render.drawWorld = function drawWorld(track, def, decor, skidMarks) {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    // Ground.
    const g = ctx.createLinearGradient(0, 0, 0, WORLD.height);
    g.addColorStop(0, def.grass);
    g.addColorStop(1, def.grassDark);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    // Sea and beach along the right edge, where the track has one.
    if (decor.sea) {
      ctx.fillStyle = def.sand;
      ctx.fillRect(decor.sea.x - 26, 0, 26, WORLD.height);
      ctx.fillStyle = def.water;
      ctx.fillRect(decor.sea.x, 0, decor.sea.w, WORLD.height);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      for (let y = 40; y < WORLD.height; y += 90) {
        ctx.beginPath();
        ctx.moveTo(decor.sea.x + 18, y);
        ctx.quadraticCurveTo(decor.sea.x + 60, y - 14, decor.sea.x + 110, y);
        ctx.stroke();
      }
    }
    // Grass texture: soft darker patches.
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 26; i += 1) {
      const x = (i * 613) % WORLD.width;
      const y = (i * 397) % WORLD.height;
      ctx.beginPath();
      ctx.ellipse(x, y, 60 + (i % 5) * 18, 26 + (i % 3) * 12, (i % 7) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // The road: dark shoulder, asphalt, white edges, dashed centre.
    const path = trackPath(track);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#191b20';
    ctx.lineWidth = track.halfWidth * 2 + 14;
    ctx.stroke(path);
    ctx.strokeStyle = def.asphalt;
    ctx.lineWidth = track.halfWidth * 2;
    ctx.stroke(path);
    ctx.strokeStyle = def.asphaltDark;
    ctx.lineWidth = track.halfWidth * 2 - 26;
    ctx.stroke(path);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke(edgePath(track, track.halfWidth - 5));
    ctx.stroke(edgePath(track, -(track.halfWidth - 5)));
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    ctx.stroke(path);
    ctx.setLineDash([]);

    // Red-white curbs where the road bends hard.
    const s = track.samples;
    let run = 0;
    for (let i = 0; i < s.length; i += 1) {
      const hard = Math.abs(s[i].curve) > 0.0016;
      if (hard) run += 1;
      if ((!hard || i === s.length - 1) && run >= 4) {
        for (let k = 0; k < run; k += 1) {
          const idx = (i - run + k + s.length) % s.length;
          const sm = s[idx];
          const red = Math.floor(k / 2) % 2 === 0;
          ctx.strokeStyle = red ? '#e5484d' : '#f5f5f5';
          ctx.lineWidth = 8;
          ctx.beginPath();
          const off = sm.curve > 0 ? track.halfWidth - 2 : -(track.halfWidth - 2);
          const nx = -Math.sin(sm.angle);
          const ny = Math.cos(sm.angle);
          const px = sm.x + nx * off;
          const py = sm.y + ny * off;
          const prev = s[(idx - 1 + s.length) % s.length];
          const qx = prev.x + -Math.sin(prev.angle) * off;
          const qy = prev.y + Math.cos(prev.angle) * off;
          ctx.moveTo(qx, qy);
          ctx.lineTo(px, py);
          ctx.stroke();
        }
        run = 0;
      } else if (!hard) {
        run = 0;
      }
    }

    // Start/finish: a checkered band across the road at sample 0.
    const s0 = s[0];
    const nx = -Math.sin(s0.angle);
    const ny = Math.cos(s0.angle);
    const fx = Math.cos(s0.angle);
    const fy = Math.sin(s0.angle);
    const cols = 8;
    const rows = 2;
    const cw = (track.halfWidth * 2) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
        const cx = s0.x + nx * (-track.halfWidth + c * cw) + fx * (r * 7 - 7);
        const cy = s0.y + ny * (-track.halfWidth + c * cw) + fy * (r * 7 - 7);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(s0.angle);
        ctx.fillRect(0, 0, 7, cw);
        ctx.restore();
      }
    }

    // Skid marks, fading.
    ctx.strokeStyle = 'rgba(15,15,18,0.55)';
    ctx.lineCap = 'round';
    for (const m of skidMarks) {
      ctx.globalAlpha = Math.max(0, m.alpha);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Trees and the grandstand.
    for (const [tx, ty] of decor.trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(tx + 4, ty + 5, 20, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f5c33';
      ctx.beginPath();
      ctx.arc(tx, ty, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2f7a45';
      ctx.beginPath();
      ctx.arc(tx - 4, ty - 4, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const st of decor.stands) {
      ctx.fillStyle = '#23262e';
      rr(ctx, st.x, st.y, st.w, st.h, 4);
      ctx.fill();
      ctx.fillStyle = '#ffb347';
      ctx.font = '700 13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★ SUNSET COAST GP ★', st.x + st.w / 2, st.y + st.h / 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  function drawCar(car, isPlayer, highlight) {
    ctx.save();
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rr(ctx, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 7);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#101114';
    const wy = [-CAR_WIDTH / 2 - 2, CAR_WIDTH / 2 - 4];
    const wx = [-CAR_LENGTH / 2 + 4, CAR_LENGTH / 2 - 10];
    for (const x of wx) for (const y of wy) ctx.fillRect(x, y, 9, 6);
    // Body.
    ctx.fillStyle = car.color;
    rr(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Nose stripe and cockpit.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(CAR_LENGTH / 2 - 9, -CAR_WIDTH / 2 + 3, 4, CAR_WIDTH - 6);
    ctx.fillStyle = '#14161c';
    rr(ctx, -4, -6, 12, 12, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,210,255,0.9)';
    rr(ctx, 0, -5, 7, 10, 3);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = car.dark || '#222';
    ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 1, 4, CAR_WIDTH + 2);
    // Number.
    ctx.fillStyle = '#fff';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), -CAR_LENGTH / 2 + 9, 0);
    ctx.restore();
    // Player marker: a small chevron above the car.
    if (isPlayer) {
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(car.x, car.y - 34);
      ctx.lineTo(car.x - 8, car.y - 46);
      ctx.lineTo(car.x + 8, car.y - 46);
      ctx.closePath();
      ctx.fill();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    if (highlight) {
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(car.x, car.y, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
  }

  render.drawCars = function drawCars(cars, player, particles) {
    // Particles under the cars, then the cars back to front by y.
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    for (const p of particles) {
      if (p.kind === 'smoke') {
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = '#cfd3da';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.strokeStyle = '#ffb347';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const sorted = [...cars].sort((a, b) => a.y - b.y);
    for (const car of sorted) drawCar(car, car === player, false);
  };

  function hudText(x, y, label, value, size = 20) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.fillText(label, x, y);
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${size}px Arial, sans-serif`;
    ctx.fillText(value, x, y + size + 4);
  }

  render.drawHUD = function drawHUD(race, player, track, message, messageAlpha) {
    const pos = positionOf(race, player);
    // Top left: race clock and laps.
    panel(ctx, 14, 14, 218, 92);
    hudText(28, 32, 'RACE TIME', formatTime(race.elapsedMs), 19);
    hudText(128, 32, 'LAST LAP', formatTime(player.lastLapMs), 19);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BEST LAP', 28, 92);
    ctx.fillStyle = '#ffb347';
    ctx.font = '700 19px Arial, sans-serif';
    ctx.fillText(formatTime(player.bestLapMs), 128, 92);

    // Top centre: lap and position.
    panel(ctx, VIEW.width / 2 - 130, 14, 260, 92);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = '800 34px Arial, sans-serif';
    ctx.fillText(`P${pos}`, VIEW.width / 2 - 52, 62);
    ctx.fillStyle = '#fff';
    ctx.font = '800 34px Arial, sans-serif';
    ctx.fillText(`LAP ${Math.min(player.lap, race.laps)}/${race.laps}`, VIEW.width / 2 + 52, 62);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.fillText('POSITION', VIEW.width / 2 - 52, 92);
    ctx.fillText('LAP', VIEW.width / 2 + 52, 92);

    // Top right: speed.
    const kmh = Math.round(Math.abs(player.speed) * KMH);
    panel(ctx, VIEW.width - 232, 14, 218, 92);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff';
    ctx.font = '800 40px Arial, sans-serif';
    ctx.fillText(String(kmh), VIEW.width - 66, 66);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('km/h', VIEW.width - 30, 66);
    const barW = 190;
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    rr(ctx, VIEW.width - 218, 84, barW, 8, 4);
    ctx.fill();
    ctx.fillStyle = kmh > 200 ? '#ff5e62' : '#7ee081';
    rr(ctx, VIEW.width - 218, 84, barW * Math.min(1, kmh / 260), 8, 4);
    ctx.fill();

    // Position tower on the centre island, off the road.
    const towerX = VIEW.width / 2 - 78;
    const towerY = 300;
    panel(ctx, towerX, towerY, 156, 34 + race.cars.length * 24);
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.fillText('STANDINGS', VIEW.width / 2, towerY + 20);
    race.positions.forEach((entry, i) => {
      const y = towerY + 34 + i * 24;
      const isPlayer = entry.car.isPlayer;
      ctx.textAlign = 'left';
      ctx.fillStyle = isPlayer ? '#ffb347' : '#fff';
      ctx.font = '700 14px Arial, sans-serif';
      ctx.fillText(`P${entry.pos}`, towerX + 12, y + 11);
      ctx.fillStyle = entry.car.color;
      ctx.beginPath();
      ctx.arc(towerX + 52, y + 6, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isPlayer ? '#ffb347' : 'rgba(255,255,255,0.9)';
      ctx.fillText(entry.car.name, towerX + 64, y + 11);
      if (i > 0) {
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = '700 11px Arial, sans-serif';
        ctx.fillText(formatGap(gapToAhead(race, entry.car)), towerX + 144, y + 11);
      }
    });

    // Wrong way warning.
    if (player.wrongWay) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff5e62';
      ctx.font = '800 30px Arial, sans-serif';
      ctx.fillText('⚠ WRONG WAY — TURN AROUND', VIEW.width / 2, 150);
    }
    // Centre message (FINAL LAP, FINISH, ...).
    if (message && messageAlpha > 0) {
      ctx.globalAlpha = Math.min(1, messageAlpha);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffb347';
      ctx.font = '800 44px Arial, sans-serif';
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.lineWidth = 8;
      ctx.strokeText(message, VIEW.width / 2, 210);
      ctx.fillText(message, VIEW.width / 2, 210);
      ctx.globalAlpha = 1;
    }
    // Controls hint, bottom left.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '700 12px Arial, sans-serif';
    ctx.fillText('W / Up accelerate · S / Down brake · A / D or Left / Right steer · P pause · M mute', 16, VIEW.height - 16);
  };

  render.drawCountdown = function drawCountdown(step) {
    // step: 3, 2, 1 or 0 (GO).
    ctx.textAlign = 'center';
    const cx = VIEW.width / 2;
    const cy = 250;
    for (let i = 0; i < 3; i += 1) {
      const lit = step === 0 || i < 3 - step;
      ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(cx - 70 + i * 70, cy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = step === 0 ? '#7ee081' : '#fff';
    ctx.font = '800 84px Arial, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 10;
    const label = step === 0 ? 'GO!' : String(step);
    ctx.strokeText(label, cx, cy + 130);
    ctx.fillText(label, cx, cy + 130);
  };

  function button(id, x, y, w, h, label, opts = {}) {
    const hot = opts.hot || false;
    ctx.fillStyle = hot ? '#ffb347' : 'rgba(255,255,255,0.12)';
    rr(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = hot ? '#ffb347' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = hot ? '#191410' : '#fff';
    ctx.font = '800 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    render.buttons.push({ id, x, y, w, h });
  }

  function drawTrackMini(track, def, x, y, w, h) {
    ctx.save();
    ctx.beginPath();
    rr(ctx, x, y, w, h, 8);
    ctx.clip();
    ctx.fillStyle = def.grassDark;
    ctx.fillRect(x, y, w, h);
    const sx = w / WORLD.width;
    const sy = h / WORLD.height;
    const s = track.samples;
    ctx.beginPath();
    ctx.moveTo(x + s[0].x * sx, y + s[0].y * sy);
    for (let i = 1; i < s.length; i += 1) ctx.lineTo(x + s[i].x * sx, y + s[i].y * sy);
    ctx.closePath();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = def.asphalt;
    ctx.lineWidth = 5;
    ctx.stroke();
    // Start dot.
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(x + s[0].x * sx, y + s[0].y * sy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  render.drawMenu = function drawMenu(tracks, trackIndex, cars, carIndex, bestTimes) {
    render.buttons = [];
    ctx.fillStyle = 'rgba(8, 10, 16, 0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = '800 58px Arial, sans-serif';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 8;
    ctx.strokeText('SUNSET COAST GP', VIEW.width / 2, 96);
    ctx.fillText('SUNSET COAST GP', VIEW.width / 2, 96);
    ctx.fillStyle = '#fff';
    ctx.font = '700 17px Arial, sans-serif';
    ctx.fillText('Six cars. Five laps. One sunset. Brake late, drift early, win it.', VIEW.width / 2, 128);

    // Track cards.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('1 · PICK A TRACK', 190, 168);
    tracks.forEach((t, i) => {
      const x = 190 + i * 460;
      const y = 178;
      const sel = i === trackIndex;
      ctx.fillStyle = sel ? 'rgba(255,179,71,0.16)' : 'rgba(10,14,22,0.72)';
      rr(ctx, x, y, 440, 150, 12);
      ctx.fill();
      ctx.strokeStyle = sel ? '#ffb347' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = sel ? 3 : 1;
      ctx.stroke();
      drawTrackMini(t.track, t.def, x + 14, y + 12, 150, 84);
      ctx.fillStyle = '#fff';
      ctx.font = '800 20px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(t.def.name, x + 180, y + 34);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = '600 13px Arial, sans-serif';
      ctx.fillText(t.def.blurb, x + 180, y + 58, 240);
      ctx.fillStyle = '#ffb347';
      ctx.font = '700 13px Arial, sans-serif';
      const best = bestTimes[t.def.id];
      ctx.fillText(best ? `Best lap  ${best}` : 'No lap set yet — be the first', x + 180, y + 84);
      render.buttons.push({ id: `track-${i}`, x, y, w: 440, h: 150 });
    });

    // Car cards.
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('2 · PICK YOUR CAR', 190, 366);
    cars.forEach((c, i) => {
      const x = 190 + i * 300;
      const y = 376;
      const sel = i === carIndex;
      ctx.fillStyle = sel ? 'rgba(255,179,71,0.16)' : 'rgba(10,14,22,0.72)';
      rr(ctx, x, y, 280, 104, 12);
      ctx.fill();
      ctx.strokeStyle = sel ? '#ffb347' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = sel ? 3 : 1;
      ctx.stroke();
      // Car silhouette.
      ctx.save();
      ctx.translate(x + 52, y + 52);
      ctx.fillStyle = c.color;
      rr(ctx, -34, -13, 68, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#14161c';
      rr(ctx, -8, -8, 16, 16, 4);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.font = '800 18px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(c.name, x + 100, y + 34);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = '600 12px Arial, sans-serif';
      ctx.fillText(c.blurb, x + 100, y + 56, 170);
      ctx.fillStyle = '#ffb347';
      ctx.font = '700 12px Arial, sans-serif';
      ctx.fillText(`Top ${Math.round(c.topSpeed * KMH)} km/h · Grip ${c.grip.toFixed(1)}`, x + 100, y + 80);
      render.buttons.push({ id: `car-${i}`, x, y, w: 280, h: 104 });
    });

    button('start', VIEW.width / 2 - 150, 512, 300, 56, '▶  START RACE', { hot: true });
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '600 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Keyboard: W / Up accelerate · S / Down brake · A / D steer · Space handbrake · P pause · M mute', VIEW.width / 2, 596);
    ctx.fillText('Touch: on-screen pedals · Mouse: click the cards and buttons', VIEW.width / 2, 618);
  };

  render.drawResults = function drawResults(race, player, trackName) {
    render.buttons = [];
    ctx.fillStyle = 'rgba(8, 10, 16, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const pos = positionOf(race, player);
    ctx.textAlign = 'center';
    ctx.fillStyle = pos === 1 ? '#ffb347' : '#fff';
    ctx.font = '800 52px Arial, sans-serif';
    ctx.fillText(pos === 1 ? '🏆 YOU WIN!' : `FINISH — P${pos}`, VIEW.width / 2, 110);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillText(`${trackName} · ${race.laps} laps · your best lap ${formatTime(player.bestLapMs)}`, VIEW.width / 2, 142);

    const x = VIEW.width / 2 - 300;
    const y = 176;
    panel(ctx, x, y, 600, 40 + race.results.length * 40 + 20);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText('POS', x + 24, y + 26);
    ctx.fillText('DRIVER', x + 90, y + 26);
    ctx.fillText('BEST LAP', x + 300, y + 26);
    ctx.fillText('TIME', x + 450, y + 26);
    race.results.forEach((car, i) => {
      const ry = y + 40 + i * 40;
      const isPlayer = car.isPlayer;
      ctx.fillStyle = isPlayer ? '#ffb347' : '#fff';
      ctx.font = '800 18px Arial, sans-serif';
      ctx.fillText(`P${i + 1}`, x + 24, ry + 24);
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x + 74, ry + 18, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isPlayer ? '#ffb347' : 'rgba(255,255,255,0.9)';
      ctx.fillText(car.name + (isPlayer ? '  (you)' : ''), x + 90, ry + 24);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '600 15px Arial, sans-serif';
      ctx.fillText(formatTime(car.bestLapMs), x + 300, ry + 24);
      ctx.fillText(i === 0 ? formatTime(car.finishMs) : `+${((car.finishMs - race.results[0].finishMs) / 1000).toFixed(1)}s`, x + 450, ry + 24);
    });
    // Cars still running get a line below the table.
    const running = race.cars.filter((c) => !c.finished);
    if (running.length > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '600 13px Arial, sans-serif';
      ctx.fillText(`Still out there: ${running.map((c) => c.name).join(', ')}`, VIEW.width / 2, y + 46 + race.results.length * 40 + 16);
    }
    button('again', VIEW.width / 2 - 320, 600, 200, 52, '↻ RACE AGAIN', { hot: true });
    button('change', VIEW.width / 2 - 100, 600, 200, 52, 'CHANGE TRACK');
    button('next', VIEW.width / 2 + 120, 600, 200, 52, 'NEXT TRACK →');
  };

  render.drawPause = function drawPause() {
    ctx.fillStyle = 'rgba(8, 10, 16, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '800 48px Arial, sans-serif';
    ctx.fillText('PAUSED', VIEW.width / 2, 330);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '600 16px Arial, sans-serif';
    ctx.fillText('Esc / P to resume · R to restart the race', VIEW.width / 2, 368);
  };

  return render;
}
