/// <reference types="cypress" />

import {
  addDefaultFixtures, addRoute, apiUrl, clusterHealth_route, FIXTURE_REF_CLUSTERHEALTH, FIXTURE_REF_NODES,
  nodes_route, refresh, upgradeProgress_route
} from './util.cy';

// Regression coverage for the Highcharts wrappers. Each chart must render exactly once,
// keep that single container across refresh/resize/navigation and log no console errors.

const CONTAINER = '.highcharts-container';
const SERIES_POINT = '.highcharts-series-group .highcharts-point';
const COLUMN_POINT = '[class=highcharts-point]';

const visitWithConsoleSpy = (url) => {
  cy.visit(url, {
    onBeforeLoad(win) {
      cy.spy(win.console, 'error').as('consoleError');
      cy.spy(win.console, 'warn').as('consoleWarn');
      cy.spy(win.console, 'log').as('consoleLog');
    }
  });
};

const messages = (spy, filter = () => true) => spy.getCalls()
  .map(call => call.args.map(arg => (arg && arg.message) || String(arg)).join(' '))
  .filter(filter);

const expectCleanConsole = () => {
  const highcharts = text => /highcharts/i.test(text);
  cy.get('@consoleError').then(spy => expect(messages(spy), 'console.error calls').to.deep.equal([]));
  cy.get('@consoleWarn').then(spy => expect(messages(spy, highcharts), 'Highcharts console.warn calls').to.deep.equal([]));
  cy.get('@consoleLog').then(spy => expect(messages(spy, highcharts), 'Highcharts console.log calls').to.deep.equal([]));
};

const expectSingleChartPer = (hostSelector, expectedHosts) => {
  cy.get(hostSelector).should('have.length', expectedHosts);
  cy.get(`${hostSelector} ${CONTAINER}`).should('have.length', expectedHosts);
  cy.get(hostSelector).each(host => {
    cy.wrap(host).find(CONTAINER).should('have.length', 1);
  });
};

const healthWithCounts = (kind, counts) => cy.fixture('clusterHealth.json').then(health => {
  const entry = health.HealthStatistics.HealthStateCountList.find(item => item.EntityKind === kind);
  entry.HealthStateCount = counts;
  return health;
});

const hoverPoint = (selector) => {
  cy.get(selector).trigger('mouseover', { force: true });
};

context('Charts', () => {

  beforeEach(() => {
    addDefaultFixtures();
    // Node throttling events are requested by several pages; unmocked they log JSON parse errors.
    addRoute('nodeEvents', 'empty-list.json', apiUrl('/EventsStore/Nodes/Events?*'));
    cy.intercept(apiUrl('/$/GetLoadInformation?*'), { fixture: 'cluster-page/upgrade/get-load-information.json' });
  });

  describe('cluster dashboard tiles', () => {
    const DASHBOARD = 'app-dashboard-tile';

    it('renders one labelled donut per tile with tooltips', () => {
      visitWithConsoleSpy('');
      cy.wait(FIXTURE_REF_CLUSTERHEALTH);

      expectSingleChartPer(DASHBOARD, 5);

      cy.get('[data-cy=nodesChart]').within(() => {
        cy.get('.highcharts-title').should('contain.text', 'Nodes');
        cy.get('.highcharts-subtitle').should('have.text', '5');
        cy.get(SERIES_POINT).should('have.length', 3);
        cy.get(`${SERIES_POINT}[fill="gray"]`).should('not.exist');
      });

      hoverPoint(`[data-cy=nodesChart] ${SERIES_POINT}:eq(1)`);
      cy.get('[data-cy=nodesChart] .highcharts-tooltip').should('be.visible')
        .invoke('text').should('match', /(Healthy|Warning|Error) : \d+/);

      expectCleanConsole();
    });

    it('shows a gray ring without tooltip for zero data and recovers on refresh', () => {
      healthWithCounts('Application', { OkCount: 0, WarningCount: 0, ErrorCount: 0 }).then(health => {
        cy.intercept('GET', clusterHealth_route, health).as('zeroHealth');
      });

      visitWithConsoleSpy('');
      cy.wait('@zeroHealth');

      cy.get('[data-cy=appsChart]').within(() => {
        cy.get('.highcharts-subtitle').should('have.text', '0');
        cy.get(`${SERIES_POINT}[fill="gray"]`).should('have.length', 1);
      });
      hoverPoint(`[data-cy=appsChart] ${SERIES_POINT}[fill="gray"]`);
      cy.wait(300);
      cy.get('[data-cy=appsChart] .highcharts-tooltip').should('not.exist');

      cy.intercept('GET', clusterHealth_route, { fixture: 'clusterHealth.json' }).as('restoredHealth');
      refresh();
      cy.wait('@restoredHealth');

      cy.get('[data-cy=appsChart]').within(() => {
        cy.get('.highcharts-subtitle').should('have.text', '1');
        cy.get(`${SERIES_POINT}[fill="gray"]`).should('not.exist');
      });
      expectSingleChartPer(DASHBOARD, 5);

      expectCleanConsole();
    });

    it('updates in place across refresh, resize and back/forward navigation', () => {
      visitWithConsoleSpy('');
      cy.wait(FIXTURE_REF_CLUSTERHEALTH);
      cy.get('[data-cy=nodesChart] .highcharts-subtitle').should('have.text', '5');

      healthWithCounts('Node', { OkCount: 6, WarningCount: 1, ErrorCount: 1 }).then(health => {
        cy.intercept('GET', clusterHealth_route, health).as('updatedHealth');
      });
      refresh();
      cy.wait('@updatedHealth');

      cy.get('[data-cy=nodesChart] .highcharts-subtitle').should('have.text', '8');
      expectSingleChartPer(DASHBOARD, 5);

      cy.viewport(900, 800);
      expectSingleChartPer(DASHBOARD, 5);
      cy.viewport(1600, 1000);

      cy.get('[data-cy=nodesChart] a').first().click();
      cy.url().should('include', '/nodes');
      cy.get('[data-cy=nodesChart]').should('not.exist');
      cy.get(DASHBOARD).each(tile => {
        cy.wrap(tile).find(CONTAINER).should('have.length', 1);
      });

      cy.go('back');
      cy.url().should('not.include', '/nodes');
      expectSingleChartPer(DASHBOARD, 5);
      cy.get('[data-cy=nodesChart] .highcharts-subtitle').should('have.text', '8');

      cy.go('forward');
      cy.url().should('include', '/nodes');
      cy.go('back');
      expectSingleChartPer(DASHBOARD, 5);

      expectCleanConsole();
    });
  });

  describe('clustermap health charts', () => {
    it('renders one health chart per section and keeps them on refresh', () => {
      visitWithConsoleSpy('/#/clustermap');
      cy.wait(FIXTURE_REF_NODES);

      cy.get('app-health-chart').should('have.length.greaterThan', 0).its('length').then(count => {
        expectSingleChartPer('app-health-chart', count);

        cy.intercept('GET', nodes_route, { fixture: 'cluster-page/clustermap/nodes.json' }).as('clustermapNodes');
        refresh();
        cy.wait('@clustermapNodes');

        expectSingleChartPer('app-health-chart', count);
      });

      expectCleanConsole();
    });
  });

  describe('metrics bar chart', () => {
    beforeEach(() => {
      cy.intercept('GET', nodes_route, { fixture: 'cluster-page/nodes-1-warning.json' });
      cy.intercept('GET', apiUrl('/Nodes/_nt_0/$/GetLoadInformation?*'), { fixture: 'node-load/get-node-load-information.json' }).as('nodeLoad');
      cy.intercept(apiUrl('/Nodes/_nt_0/$/GetHealth?EventsHealthStateFilter=0&api-version=3.0'), { fixture: 'cluster-page/node-health.json' });
    });

    it('renders once and survives metric toggles, tab switches, refresh and resize', () => {
      const SERIES = 'app-bar-chart .highcharts-series-group .highcharts-series';
      const toggleMetric = () => cy.contains('button.metric-container', 'Reserved CpuCores').click();

      visitWithConsoleSpy('/#/metrics');
      cy.wait('@nodeLoad');

      // No metric is selected by default, so the chart starts empty.
      expectSingleChartPer('app-bar-chart', 1);
      cy.get(SERIES).should('not.exist');

      toggleMetric();
      cy.get(SERIES).should('have.length', 1);
      cy.get('app-bar-chart .highcharts-xaxis-labels').should('contain.text', '_nt_0');
      expectSingleChartPer('app-bar-chart', 1);

      toggleMetric();
      cy.get(SERIES).should('not.exist');
      toggleMetric();
      cy.get(SERIES).should('have.length', 1);
      expectSingleChartPer('app-bar-chart', 1);

      cy.get('[data-cy=tabs]').within(() => {
        cy.contains('Map').click();
        cy.contains('Chart').click();
      });
      expectSingleChartPer('app-bar-chart', 1);
      cy.get(SERIES).should('have.length', 1);

      refresh();
      cy.wait('@nodeLoad');
      expectSingleChartPer('app-bar-chart', 1);
      cy.get(SERIES).should('have.length', 1);

      cy.viewport(900, 800);
      expectSingleChartPer('app-bar-chart', 1);
      cy.viewport(1600, 1000);

      expectCleanConsole();
    });
  });

  describe('repair job duration chart', () => {
    // Legend symbols also carry the highcharts-point class, so scope point counts to the plot area.
    const COLUMNS = `app-repair-job-chart .highcharts-series-group ${COLUMN_POINT}`;
    const LEGEND_ITEMS = 'app-repair-job-chart .highcharts-legend-item';

    const setup = (file) => {
      addRoute('repairs', file, apiUrl('/$/GetRepairTaskList?*'));
      visitWithConsoleSpy('/#/repairtasks');
      cy.wait('@getrepairs');
    };

    it('keeps one chart with all points across refresh and tab switches', () => {
      setup('cluster-page/repair-jobs/simple.json');

      cy.contains('Duration Graph').click();
      expectSingleChartPer('app-repair-job-chart', 1);
      cy.get(COLUMNS).should('have.length', 18);
      cy.get(LEGEND_ITEMS).should('have.length', 3);

      refresh();
      cy.wait('@getrepairs');
      expectSingleChartPer('app-repair-job-chart', 1);
      cy.get(COLUMNS).should('have.length', 18);

      cy.contains('Timeline').click();
      cy.contains('Duration Graph').click();
      expectSingleChartPer('app-repair-job-chart', 1);
      cy.get(COLUMNS).should('have.length', 18);
      cy.get(LEGEND_ITEMS).should('have.length', 3);

      expectCleanConsole();
    });

    it('renders an empty chart without points for no repair jobs', () => {
      setup('empty-list.json');

      cy.contains('Duration Graph').click();
      expectSingleChartPer('app-repair-job-chart', 1);
      cy.get(LEGEND_ITEMS).should('have.length', 3);
      cy.get(COLUMNS).should('have.length', 0);

      expectCleanConsole();
    });
  });

  describe('upgrade progress chart', () => {
    it('renders one point per upgrade domain and keeps a single chart on refresh', () => {
      cy.intercept('GET', upgradeProgress_route, { fixture: 'upgrade-in-progress.json' }).as('inprogress');

      visitWithConsoleSpy('/#/details');
      cy.wait('@inprogress');

      cy.contains('Cluster Upgrade In Progress');
      expectSingleChartPer('app-upgrade-progress', 1);
      cy.get(`app-upgrade-progress ${SERIES_POINT}`).should('have.length', 5);
      cy.get('app-upgrade-progress .highcharts-data-labels').should('contain.text', 'UD : 0').and('contain.text', 'UD : 4');

      hoverPoint(`app-upgrade-progress ${SERIES_POINT}:eq(4)`);
      cy.get('app-upgrade-progress .highcharts-tooltip').should('be.visible').and('contain.text', 'UD : 4');

      refresh();
      cy.wait('@inprogress');
      expectSingleChartPer('app-upgrade-progress', 1);
      cy.get(`app-upgrade-progress ${SERIES_POINT}`).should('have.length', 5);

      expectCleanConsole();
    });
  });

  describe('naming event time series', () => {
    const openNaming = () => {
      cy.get('[data-cy=navtabs]').within(() => {
        cy.contains('naming').click();
      });
      cy.wait('@getevents');
      cy.url().should('include', 'naming');
    };

    it('keeps one chart per metric across tabs, resize, navigation and toggling data off', () => {
      addRoute('events', 'empty-list.json', apiUrl('/EventsStore/Cluster/Events?*'));
      addRoute('events', 'cluster-page/naming/naming-partitions.json', apiUrl('/Applications/System/$/GetServices/System%2FNamingService/$/GetPartitions?*'));
      addRoute('events', 'cluster-page/naming/naming-partition-1000.json', apiUrl('/EventsStore/Partitions/00000000-0000-0000-0000-000000001000/$/Replicas/Events?*'));
      visitWithConsoleSpy('/#/');
      openNaming();

      expectSingleChartPer('[data-cy=metric]', 3);
      cy.get(COLUMN_POINT).should('have.length', 12);

      cy.get('app-timeseries').within(() => {
        cy.contains('a', 'Data').click();
        cy.contains('a', 'Charts').click();
      });
      expectSingleChartPer('[data-cy=metric]', 3);
      cy.get(COLUMN_POINT).should('have.length', 12);

      cy.viewport(900, 800);
      expectSingleChartPer('[data-cy=metric]', 3);
      cy.viewport(1600, 1000);

      cy.get('[data-cy=navtabs]').within(() => {
        cy.contains('details').click();
      });
      cy.url().should('include', 'details');
      cy.get('app-timeseries').should('not.exist');
      cy.go('back');
      cy.url().should('include', 'naming');
      expectSingleChartPer('[data-cy=metric]', 3);
      cy.get(COLUMN_POINT).should('have.length', 12);

      // Toggling off the only partition empties the data set, which removes the charts.
      cy.get('[data-cy=overviewpanel]').first().within(() => {
        cy.contains('1000').click();
      });
      cy.get(COLUMN_POINT).should('have.length', 0);
      cy.get(CONTAINER).should('not.exist');

      expectCleanConsole();
    });

    it('shows the empty state without charts when there is no naming data', () => {
      addRoute('events', 'empty-list.json', apiUrl('/EventsStore/Cluster/Events?*'));
      addRoute('events', 'cluster-page/naming/naming-partitions.json', apiUrl('/Applications/System/$/GetServices/System%2FNamingService/$/GetPartitions?*'));
      addRoute('events', 'empty-list.json', apiUrl('/EventsStore/Partitions/00000000-0000-0000-0000-000000001000/$/Replicas/Events?*'));
      visitWithConsoleSpy('/#/');
      openNaming();

      cy.contains('No data to display');
      cy.get('app-timeseries').should('not.exist');
      cy.get(CONTAINER).should('not.exist');

      expectCleanConsole();
    });
  });

  describe('replication trend line', () => {
    const appName = 'VisualObjectsApplicationType';
    const serviceName = 'VisualObjects.ActorService';
    const partitionId = '28bfaf73-37b0-467d-9d47-d011b0aedbc0';
    const primaryReplica = '132429154475414363';
    const secondaryTile = '[data-cy=132422367823912071]';
    const partitionsRoute = `/Applications/${appName}/$/GetServices/${appName}%2F${serviceName}/$/GetPartitions`;
    const TREND = 'app-replication-trend-line';

    beforeEach(() => {
      addRoute('services', 'app-page/services.json', apiUrl(`/Applications/${appName}/$/GetServices?*`));
      addRoute('partitions', 'partition-page/partitions.json', apiUrl(`${partitionsRoute}?*`));
      addRoute('partitionInfo', 'partition-page/stateful-partition-info.json', apiUrl(`${partitionsRoute}/${partitionId}?*`));
      addRoute('replicasList', 'partition-page/replicas.json', apiUrl(`${partitionsRoute}/${partitionId}/$/GetReplicas?*`));
      addRoute('health', 'partition-page/health.json', apiUrl(`${partitionsRoute}/${partitionId}/$/GetHealth?*`));
      addRoute('load', 'partition-page/load.json', apiUrl(`${partitionsRoute}/${partitionId}/$/GetLoadInformation?*`));
      addRoute('replicaDetail', 'partition-page/replica-detail.json', apiUrl(`/Nodes/_nt_1/$/GetPartitions/${partitionId}/$/GetReplicas/${primaryReplica}/$/GetDetail?*`));
    });

    it('keeps one chart while data accumulates, in fullscreen and after reopening', () => {
      visitWithConsoleSpy(`/#/apptype/${appName}/app/${appName}/service/${appName}%252F${serviceName}/partition/${partitionId}`);
      cy.wait(['@getpartitionInfo', '@getreplicaDetail']);

      cy.get(secondaryTile).find('[data-cy=view-replication]').click();
      expectSingleChartPer(TREND, 1);

      cy.wait(1100);
      refresh();
      cy.wait('@getreplicaDetail');
      cy.wait(1100);
      refresh();
      cy.wait('@getreplicaDetail');

      cy.get(`${TREND} .highcharts-series-group .highcharts-graph`).should('exist');
      cy.get(`${TREND} ${SERIES_POINT}`, { timeout: 5000 }).should('have.length.greaterThan', 0);
      expectSingleChartPer(TREND, 1);

      cy.get(secondaryTile).find('.mif-enlarge').click();
      cy.get(`${secondaryTile} .show-replication.fullscreen`).should('exist');
      expectSingleChartPer(TREND, 1);
      cy.get(secondaryTile).find('.mif-shrink').click();
      cy.get(`${secondaryTile} .show-replication.fullscreen`).should('not.exist');
      expectSingleChartPer(TREND, 1);

      cy.get(secondaryTile).find('[data-cy=view-replication]').click();
      cy.get(TREND).should('not.exist');
      cy.get(secondaryTile).find('[data-cy=view-replication]').click();
      expectSingleChartPer(TREND, 1);
      cy.get(`${TREND} ${SERIES_POINT}`, { timeout: 5000 }).should('have.length.greaterThan', 0);

      expectCleanConsole();
    });
  });
});
