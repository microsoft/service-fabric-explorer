import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, RouterModule } from '@angular/router';
import { Chart, charts, Point, TooltipFormatterCallbackFunction } from 'highcharts';
// Same Highcharts modules as app-initializers.ts.
import 'highcharts/modules/accessibility';
import 'highcharts/modules/sankey';
import 'highcharts/modules/organization';
import { DashboardViewModel, IDashboardDataPointViewModel } from 'src/app/ViewModels/DashboardViewModels';
import { BarChartComponent } from './bar-chart/bar-chart.component';
import { DashboardTileComponent } from './dashboard-tile/dashboard-tile.component';
import { HealthChartComponent } from './health-chart/health-chart.component';

// Rendering checks for the shared Highcharts wrappers, so Highcharts upgrades are caught by unit tests.
describe('Highcharts chart components', () => {
  let consoleError: ReturnType<typeof vi.spyOn>;
  let consoleWarn: ReturnType<typeof vi.spyOn>;

  const chartOf = (component: object): Chart => (component as unknown as { chart: Chart }).chart;
  const containers = (fixture: ComponentFixture<unknown>) =>
    (fixture.nativeElement as HTMLElement).querySelectorAll('.highcharts-container');
  const textOf = (el: { element: Element }) => el.element.textContent;
  const pointValues = (c: Chart, series = 0) => c.series[series].points.map(p => p.y);
  const pointColors = (c: Chart) => c.series[0].points.map(p => p.color);
  const tooltipText = (c: Chart, point: Point) => {
    const formatter = c.tooltip.options.formatter as unknown as (this: Point) => string;
    return formatter.call(point);
  };

  const nodesTile = (up: number, disabled: number, down: number) =>
    DashboardViewModel.fromNodeStatusCount('Nodes', 'Node', true, { UpCount: up, DisabledCount: disabled, DownCount: down });

  const healthPoints = (ok: number, warning: number, error: number): IDashboardDataPointViewModel[] =>
    DashboardViewModel.fromHealthStateCount('Apps', 'App', false, { OkCount: ok, WarningCount: warning, ErrorCount: error }).dataPoints;

  beforeEach(async () => {
    consoleError = vi.spyOn(console, 'error');
    consoleWarn = vi.spyOn(console, 'warn');
    await TestBed.configureTestingModule({
      declarations: [DashboardTileComponent, HealthChartComponent, BarChartComponent],
      imports: [CommonModule, RouterModule],
      providers: [provideRouter([])]
    }).compileComponents();
  });

  afterEach(() => {
    const errors = consoleError.mock.calls;
    // NG0956 is a dev-mode notice from the existing `track dataPoint` in dashboard-tile.component.html when a refresh
    // supplies new view models; it is unrelated to Highcharts.
    const warnings = consoleWarn.mock.calls.filter((args: unknown[]) => !String(args[0]).startsWith('NG0956'));
    vi.restoreAllMocks();
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
  });

  describe('DashboardTileComponent', () => {
    let fixture: ComponentFixture<DashboardTileComponent>;

    const render = (data: DashboardViewModel) => {
      fixture.componentRef.setInput('data', data);
      fixture.detectChanges();
      return chartOf(fixture.componentInstance);
    };

    beforeEach(() => {
      fixture = TestBed.createComponent(DashboardTileComponent);
    });

    afterEach(() => {
      chartOf(fixture.componentInstance)?.destroy();
    });

    it('renders one donut with the title, total and a point per state', () => {
      const c = render(nodesTile(3, 1, 0));

      expect(containers(fixture).length).toBe(1);
      expect(c.chartWidth).toBe(236);
      expect(textOf(c.title)).toBe('Nodes');
      expect(textOf(c.subtitle)).toBe('4');
      expect(pointValues(c)).toEqual([0, 1, 3]);
      expect(c.series[0].points.map(p => p.name)).toEqual(['Down', 'Disabled', 'Up']);
      expect(pointColors(c)).toEqual(['var(--badge-error)', 'var(--badge-warning)', 'var(--badge-ok)']);
      expect(c.tooltip.options.enabled).toBe(true);
      expect(tooltipText(c, c.series[0].points[2])).toBe('Up : 3');
    });

    it('shows a gray ring and disables the tooltip when every count is zero', () => {
      const c = render(nodesTile(0, 0, 0));

      expect(textOf(c.subtitle)).toBe('0');
      expect(pointValues(c)).toEqual([0, 0, 0, 1]);
      expect(pointColors(c)[3]).toBe('gray');
      expect(c.tooltip.options.enabled).toBe(false);
    });

    it('uses the singular title and small tile size for a single entity', () => {
      const data = DashboardViewModel.fromHealthStateCount('Apps', 'App', false, { OkCount: 1, WarningCount: 0, ErrorCount: 0 });
      const c = render(data);

      expect(c.chartWidth).toBe(156);
      expect(textOf(c.title)).toBe('App');
      expect(textOf(c.subtitle)).toBe('1');
    });

    it('updates the existing chart on refresh instead of drawing another one', () => {
      const c = render(nodesTile(3, 1, 0));

      render(nodesTile(0, 0, 0));
      expect(chartOf(fixture.componentInstance)).toBe(c);
      expect(textOf(c.subtitle)).toBe('0');
      expect(pointValues(c)).toEqual([0, 0, 0, 1]);
      expect(c.tooltip.options.enabled).toBe(false);

      render(nodesTile(5, 0, 2));
      expect(textOf(c.subtitle)).toBe('7');
      expect(pointValues(c)).toEqual([2, 0, 5]);
      expect(c.tooltip.options.enabled).toBe(true);
      expect(containers(fixture).length).toBe(1);
    });

    it('keeps the chart inside the router link when the tile has a view path', () => {
      const data = DashboardViewModel.fromNodeStatusCount('Nodes', 'Node', true, { UpCount: 2, DisabledCount: 0, DownCount: 0 },
        undefined, '/nodes');
      render(data);

      const link = (fixture.nativeElement as HTMLElement).querySelector('a');
      expect(link?.getAttribute('href')).toBe('/nodes');
      expect(link?.querySelectorAll('.highcharts-container').length).toBe(1);
    });
  });

  describe('HealthChartComponent', () => {
    let fixture: ComponentFixture<HealthChartComponent>;

    const render = (data: IDashboardDataPointViewModel[], title: number) => {
      fixture.componentRef.setInput('data', data);
      fixture.componentRef.setInput('title', title);
      fixture.detectChanges();
      return chartOf(fixture.componentInstance);
    };

    beforeEach(() => {
      fixture = TestBed.createComponent(HealthChartComponent);
      fixture.componentRef.setInput('width', '120');
      fixture.componentRef.setInput('description', 'Applications');
    });

    afterEach(() => {
      chartOf(fixture.componentInstance)?.destroy();
    });

    it('renders a ring of the requested size with health colors', () => {
      const c = render(healthPoints(4, 1, 1), 6);

      expect(containers(fixture).length).toBe(1);
      expect(c.chartWidth).toBe(120);
      expect(c.chartHeight).toBe(120);
      expect(textOf(c.subtitle)).toBe('6');
      expect(pointValues(c)).toEqual([1, 1, 4]);
      expect(pointColors(c)).toEqual(['#E81123', '#FCD116', '#7FBA00']);
      expect(c.tooltip.options.enabled).toBe(true);
      expect(tooltipText(c, c.series[0].points[0])).toBe('Error : 1');
    });

    it('switches between data and the empty gray ring on change without redrawing the chart', () => {
      const c = render(healthPoints(4, 1, 1), 6);

      render(healthPoints(0, 0, 0), 0);
      expect(chartOf(fixture.componentInstance)).toBe(c);
      expect(textOf(c.subtitle)).toBe('0');
      expect(pointValues(c)).toEqual([0, 0, 0, 1]);
      expect(pointColors(c)[3]).toBe('gray');
      expect(c.tooltip.options.enabled).toBe(false);

      render(healthPoints(2, 0, 0), 2);
      expect(textOf(c.subtitle)).toBe('2');
      expect(pointValues(c)).toEqual([0, 0, 2]);
      expect(containers(fixture).length).toBe(1);
    });
  });

  describe('BarChartComponent', () => {
    let fixture: ComponentFixture<BarChartComponent>;

    // jsdom has no SVG layout, so cartesian columns are not drawn; Cypress covers their rendering.
    const columnCount = () => chartOf(fixture.componentInstance).series.reduce((sum, s) => sum + s.points.length, 0);

    beforeEach(() => {
      fixture = TestBed.createComponent(BarChartComponent);
      fixture.detectChanges();
    });

    it('adds, updates and removes series as the data set changes', () => {
      const c = chartOf(fixture.componentInstance);
      expect(c.series.length).toBe(0);

      const tooltip: TooltipFormatterCallbackFunction = function() { return `${this.series.name}: ${this.y}`; };
      fixture.componentRef.setInput('xAxisCategories', ['node1', 'node2']);
      fixture.componentRef.setInput('title', 'Load');
      fixture.componentRef.setInput('subtitle', 'Cluster metrics');
      fixture.componentRef.setInput('tooltip', tooltip);
      fixture.componentRef.setInput('dataSet', [{ label: 'CPU', data: [1, 2] }, { label: 'Memory', data: [3, 4] }]);
      fixture.detectChanges();

      expect(chartOf(fixture.componentInstance)).toBe(c);
      expect(containers(fixture).length).toBe(1);
      expect(c.series.map(s => s.name)).toEqual(['CPU', 'Memory']);
      expect(pointValues(c, 1)).toEqual([3, 4]);
      expect(c.xAxis[0].categories).toEqual(['node1', 'node2']);
      expect(textOf(c.title)).toBe('Load');
      expect(textOf(c.subtitle)).toBe('Cluster metrics');
      expect(c.tooltip.options.formatter).toBe(tooltip);
      expect(columnCount()).toBe(4);

      fixture.componentRef.setInput('dataSet', [{ label: 'CPU', data: [7, 8] }, { label: 'Memory', data: [5, 6] }]);
      fixture.detectChanges();

      expect(pointValues(c, 0)).toEqual([7, 8]);
      expect(pointValues(c, 1)).toEqual([5, 6]);
      expect(columnCount()).toBe(4);

      fixture.componentRef.setInput('dataSet', [{ label: 'CPU', data: [9, 10] }]);
      fixture.detectChanges();

      expect(c.series.map(s => s.name)).toEqual(['CPU']);
      expect(pointValues(c)).toEqual([9, 10]);
      expect(columnCount()).toBe(2);

      fixture.componentRef.setInput('dataSet', []);
      fixture.detectChanges();
      expect(c.series.length).toBe(0);
      expect(columnCount()).toBe(0);
    });

    it('destroys the chart when the component is destroyed', () => {
      const c = chartOf(fixture.componentInstance);
      const index = c.index;
      expect(charts[index]).toBe(c);

      fixture.destroy();

      expect(charts[index]).toBeUndefined();
      expect(c.container).toBeUndefined();
    });
  });
});
