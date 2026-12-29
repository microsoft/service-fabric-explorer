import { AST, Chart, chart, Options } from 'highcharts';
// Same Highcharts modules as app-initializers.ts.
import 'highcharts/modules/accessibility';
import 'highcharts/modules/sankey';
import 'highcharts/modules/organization';

// Regression checks for Highcharts advisories fixed by the 13.1.x upgrade. Each test fails on highcharts 13.0.0.
describe('Highcharts security fixes', () => {
  let container: HTMLDivElement;
  let rendered: Chart | undefined;

  const render = (options: Options) => {
    rendered = chart(container, {
      chart: { animation: false, width: 400, height: 300 },
      credits: { enabled: false },
      ...options
    });
    return rendered;
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    rendered?.destroy();
    rendered = undefined;
    container.remove();
    // Undo any pollution so a regression cannot leak into other tests.
    for (const key of ['0', 'sfxPolluted']) {
      delete (Object.prototype as Record<string, unknown>)[key];
    }
    delete (Object as unknown as Record<string, unknown>)['0'];
  });

  it('drops javascript: xlink:href values from sanitized markup (GHSA-mw4f-gj5x-6xr4 / CVE-2026-116796)', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    new AST('<a xlink:href="javascript:alert(1)">unsafe</a><a href="https://example.com">safe</a>').addToDOM(svg);

    expect(svg.innerHTML).not.toContain('javascript:');
    expect(svg.innerHTML).toContain('https://example.com');
  });

  it('does not serialize a javascript: xlink:href from text options into the chart markup (GHSA-mw4f-gj5x-6xr4)', () => {
    const c = render({
      title: { text: '<a xlink:href="javascript:alert(1)">title</a>' },
      series: [{ type: 'column', data: [1, 2] }]
    });

    expect(c.container.innerHTML).toContain('title');
    expect(c.container.innerHTML).not.toContain('javascript:');
  });

  it('does not write point option keys to Object.prototype when building columns (GHSA-gfvx-2c2g-38wq / CVE-2026-118249)', () => {
    render({
      series: [{
        type: 'column',
        data: [JSON.parse('{"y": 1, "__proto__": "sfx-polluted", "constructor": "sfx-polluted"}')]
      }]
    });

    expect(Object.prototype.hasOwnProperty.call(Object.prototype, '0')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(Object, '0')).toBe(false);
    expect(({} as Record<string, unknown>)['0']).toBeUndefined();
  });

  it('does not follow __proto__ segments in dotted series.keys paths (GHSA-rmqc-xvr3-v46c / CVE-2026-118250)', () => {
    render({
      series: [{
        type: 'column',
        keys: ['__proto__.sfxPolluted', 'y'],
        data: [['sfx-polluted', 1] as unknown as number]
      }]
    });

    expect(({} as Record<string, unknown>)['sfxPolluted']).toBeUndefined();
  });
});
