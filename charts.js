/* Tiny dependency-free charts. Bar chart renders as inline SVG,
   horizontal distributions render as styled divs. */

const Charts = {
  /* data: [{label, value}] — vertical bars, e.g. usage per day */
  bars(data, opts = {}) {
    const W = 700, H = opts.height || 200, pad = 24, bottom = 26;
    const max = Math.max(1, ...data.map(d => d.value));
    const bw = (W - pad * 2) / data.length;
    let svg = '';
    data.forEach((d, i) => {
      const h = Math.round((d.value / max) * (H - bottom - 18));
      const x = pad + i * bw + bw * 0.15;
      const y = H - bottom - h;
      svg += `<rect x="${x.toFixed(1)}" y="${y}" width="${(bw * 0.7).toFixed(1)}" height="${h}" rx="4" fill="var(--accent)" opacity="${d.value ? 1 : 0.25}"/>`;
      if (d.value) svg += `<text x="${(x + bw * 0.35).toFixed(1)}" y="${y - 5}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--muted)">${U.qty(d.value)}</text>`;
      svg += `<text x="${(x + bw * 0.35).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="var(--muted)">${U.esc(d.label)}</text>`;
    });
    return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${svg}</svg>`;
  },

  /* data: [{label, value, display?}] — horizontal bar list */
  hbars(data, fmt) {
    const max = Math.max(1, ...data.map(d => d.value));
    return data.map(d => `
      <div class="hbar-row">
        <div class="hbar-label" title="${U.esc(d.label)}">${U.esc(d.label)}</div>
        <div class="hbar-track"><div class="hbar-fill" style="width:${Math.max(2, Math.round(d.value / max * 100))}%"></div></div>
        <div class="hbar-val">${d.display != null ? d.display : U.qty(d.value)}</div>
      </div>`).join('') || '<div class="empty small">No data yet</div>';
  }
};
