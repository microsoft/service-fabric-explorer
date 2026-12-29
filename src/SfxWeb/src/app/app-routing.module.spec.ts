import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location, PlatformLocation } from '@angular/common';
import {
  ActivatedRouteSnapshot, Event, NavigationEnd, NavigationError, provideRouter, Router, RouterLink, RouterOutlet, Routes, withHashLocation
} from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { filter } from 'rxjs/operators';

import { routes as appRoutes } from './app-routing.module';
import { RoutesService } from './services/routes.service';

@Component({
  selector: 'app-route-stub-base',
  template: `<router-outlet></router-outlet>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterOutlet]
})
class StubBaseComponent {}

@Component({ selector: 'app-route-stub-essentials', template: `Essentials`, changeDetection: ChangeDetectionStrategy.Eager })
class StubEssentialsComponent {}

@Component({ selector: 'app-route-stub-details', template: `Details`, changeDetection: ChangeDetectionStrategy.Eager })
class StubDetailsComponent {}

// The real SFX route table with each lazy feature module replaced by routes of the same shape as the feature
// routing modules (`path: ''` BaseComponent with `''` and named children), so recognition is tested without the views.
const stubbedAppRoutes: Routes = appRoutes.map(route => ({
  path: route.path,
  loadChildren: () => Promise.resolve([{
    path: '', component: StubBaseComponent, children: [
      { path: 'details', component: StubDetailsComponent },
      { path: '', component: StubEssentialsComponent }
    ]
  }])
}));

@Component({
  template: `<a id="entity-link" [routerLink]="link()">entity</a><router-outlet></router-outlet>`,
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterOutlet, RouterLink]
})
class HostComponent {
  link = signal('/');
}

const appTypeName = 'VotingType';
const appId = 'fabric:/Voting App';
const serviceId = 'fabric:/Voting App/Voting#Web';
const partitionId = '2ef1c4a3-07b0-4f3f-9b0d-8c3f1d4b6a11';
const replicaId = '132453564564564';
const nodeName = '_nt_0 / zone%1';
const activationId = 'act:1';
const enc = (value: string) => RoutesService.doubleEncode(value);

// [url built by RoutesService, matched top-level route pattern, expected route params]
const entityRoutes: [string, string, Record<string, string>][] = [
  [RoutesService.getClusterViewPath(), '', {}],
  [RoutesService.getAppsViewPath(), 'apps', {}],
  [RoutesService.getNodesViewPath(), 'nodes', {}],
  [RoutesService.getSystemAppsViewPath(), 'system/apps', {}],
  [RoutesService.getAppTypeViewPath(appTypeName), 'apptype/:appTypeName', { appTypeName: enc(appTypeName) }],
  [RoutesService.getAppViewPath(appTypeName, appId), 'apptype/:appTypeName/app/:appId', { appTypeName: enc(appTypeName), appId: enc(appId) }],
  [RoutesService.getServiceViewPath(appTypeName, appId, serviceId), 'apptype/:appTypeName/app/:appId/service/:serviceId',
    { appTypeName: enc(appTypeName), appId: enc(appId), serviceId: enc(serviceId) }],
  [RoutesService.getPartitionViewPath(appTypeName, appId, serviceId, partitionId),
    'apptype/:appTypeName/app/:appId/service/:serviceId/partition/:partitionId',
    { appTypeName: enc(appTypeName), appId: enc(appId), serviceId: enc(serviceId), partitionId }],
  [RoutesService.getReplicaViewPath(appTypeName, appId, serviceId, partitionId, replicaId),
    'apptype/:appTypeName/app/:appId/service/:serviceId/partition/:partitionId/replica/:replicaId',
    { appTypeName: enc(appTypeName), appId: enc(appId), serviceId: enc(serviceId), partitionId, replicaId }],
  [RoutesService.getNodeViewPath(nodeName), 'node/:nodeName', { nodeName: enc(nodeName) }],
  [RoutesService.getDeployedAppViewPath(nodeName, appId), 'node/:nodeName/deployedapp/:appId', { nodeName: enc(nodeName), appId: enc(appId) }],
  [RoutesService.getDeployedServiceViewPath(nodeName, appId, serviceId, activationId),
    'node/:nodeName/deployedapp/:appId/deployedservice/:serviceId/activationid/:activationId',
    { nodeName: enc(nodeName), appId: enc(appId), serviceId: enc(serviceId), activationId: enc(activationId) }],
  [RoutesService.getDeployedReplicaViewPath(nodeName, appId, serviceId, '', partitionId, replicaId),
    'node/:nodeName/deployedapp/:appId/deployedservice/:serviceId/partition/:partitionId/replica/:replicaId',
    { nodeName: enc(nodeName), appId: enc(appId), serviceId: enc(serviceId), partitionId, replicaId }],
  [RoutesService.getCodePackageViewPath(nodeName, appId, serviceId, activationId, 'Code'),
    'node/:nodeName/deployedapp/:appId/deployedservice/:serviceId/activationid/:activationId/codepackage/:codePackageName',
    { nodeName: enc(nodeName), appId: enc(appId), serviceId: enc(serviceId), activationId: enc(activationId), codePackageName: 'Code' }],
];

const leafOf = (snapshot: ActivatedRouteSnapshot): ActivatedRouteSnapshot =>
  snapshot.firstChild ? leafOf(snapshot.firstChild) : snapshot;

const nextNavigationEnd = (router: Router) =>
  firstValueFrom(router.events.pipe(filter((e: Event) => e instanceof NavigationEnd || e instanceof NavigationError)));

describe('AppRoutingModule routes', () => {
  let router: Router;
  let location: Location;
  let platformLocation: PlatformLocation;
  let fixture: ComponentFixture<HostComponent>;
  let navigationErrors: NavigationError[];
  let consoleError: ReturnType<typeof vi.spyOn>;

  const matchedPattern = () => router.routerState.snapshot.root.firstChild?.routeConfig?.path;
  const entityParams = () => router.routerState.snapshot.root.firstChild?.params;
  const renderedText = async () => {
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).textContent?.replace('entity', '').trim();
  };

  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error');
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideRouter(stubbedAppRoutes, withHashLocation())]
    });
    router = TestBed.inject(Router);
    location = TestBed.inject(Location);
    platformLocation = TestBed.inject(PlatformLocation);
    navigationErrors = [];
    router.events.subscribe(e => { if (e instanceof NavigationError) { navigationErrors.push(e); } });
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => {
    expect(navigationErrors).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it.each(entityRoutes)('recognizes %s and restores it from a hash deep link', async (path, pattern, params) => {
    expect(await router.navigate([path])).toBe(true);
    expect(matchedPattern()).toBe(pattern);
    expect(entityParams()).toEqual(params);
    expect(await renderedText()).toBe('Essentials');

    // Refresh / deep link: re-run recognition from the serialized URL in the address bar hash.
    const deepLink = location.path(true);
    expect(router.serializeUrl(router.parseUrl(platformLocation.hash.substring(1)))).toBe(router.serializeUrl(router.parseUrl(deepLink)));
    await router.navigateByUrl('/networking');
    expect(await router.navigateByUrl(deepLink)).toBe(true);
    expect(matchedPattern()).toBe(pattern);
    expect(entityParams()).toEqual(params);

    // Entity sub pages (empty-path parent with named child) still resolve under the deep route.
    expect(await router.navigate([`${path}/details`.replace('//', '/')])).toBe(true);
    expect(matchedPattern()).toBe(pattern);
    expect(leafOf(router.routerState.snapshot.root).routeConfig?.path).toBe('details');
    expect(await renderedText()).toBe('Details');
  });

  it('falls back to the cluster route for unknown URLs instead of a blank view', async () => {
    expect(await router.navigateByUrl('/no/such/view;32=x?y=1')).toBe(true);
    expect(matchedPattern()).toBe('**');
    expect(await renderedText()).toBe('Essentials');
  });

  it('starts from a hash deep link and supports back and forward', async () => {
    const replicaPath = RoutesService.getReplicaViewPath(appTypeName, appId, serviceId, partitionId, replicaId);
    platformLocation.replaceState(null, '', '/#' + router.serializeUrl(router.createUrlTree([replicaPath])));

    router.initialNavigation();
    await nextNavigationEnd(router);
    expect(matchedPattern()).toBe(entityRoutes[8][1]);
    expect(entityParams()).toEqual(entityRoutes[8][2]);

    const nodePath = RoutesService.getNodeViewPath(nodeName);
    await router.navigate([nodePath]);
    await router.navigate([RoutesService.getDeployedAppViewPath(nodeName, appId)]);
    expect(matchedPattern()).toBe('node/:nodeName/deployedapp/:appId');

    let navigated = nextNavigationEnd(router);
    location.back();
    await navigated;
    expect(matchedPattern()).toBe('node/:nodeName');
    expect(entityParams()).toEqual({ nodeName: enc(nodeName) });

    navigated = nextNavigationEnd(router);
    location.back();
    await navigated;
    expect(matchedPattern()).toBe(entityRoutes[8][1]);

    navigated = nextNavigationEnd(router);
    location.forward();
    await navigated;
    expect(matchedPattern()).toBe('node/:nodeName');
    expect(await renderedText()).toBe('Essentials');
  });

  it('renders RouterLink hash hrefs for encoded entity paths and follows input changes', async () => {
    const servicePath = RoutesService.getServiceViewPath(appTypeName, appId, serviceId);
    fixture.componentInstance.link.set(servicePath);
    await fixture.whenStable();
    const anchor = (fixture.nativeElement as HTMLElement).querySelector('#entity-link') as HTMLAnchorElement;
    expect(anchor.getAttribute('href')).toBe('#' + router.serializeUrl(router.createUrlTree([servicePath])));
    expect(anchor.getAttribute('href')).toContain('Voting%2520App');

    const deployedAppPath = RoutesService.getDeployedAppViewPath(nodeName, appId);
    fixture.componentInstance.link.set(deployedAppPath);
    await fixture.whenStable();
    expect(anchor.getAttribute('href')).toBe('#' + router.serializeUrl(router.createUrlTree([deployedAppPath])));

    const navigated = nextNavigationEnd(router);
    anchor.click();
    await navigated;
    expect(matchedPattern()).toBe('node/:nodeName/deployedapp/:appId');
    expect(entityParams()).toEqual({ nodeName: enc(nodeName), appId: enc(appId) });
  });

  it('preserves numeric matrix, query and fragment parameters (GHSA-ff3f-86qr-9cv3)', async () => {
    const url = '/node/node1;31=small;32=boundary;990=first;2522=second/details?32=query&2522=last#summary';

    expect(await router.navigateByUrl(url)).toBe(true);

    expect(location.path(true)).toBe(url);
    expect(matchedPattern()).toBe('node/:nodeName');
    expect(entityParams()).toEqual({ nodeName: 'node1', '31': 'small', '32': 'boundary', '990': 'first', '2522': 'second' });
    expect(router.routerState.snapshot.root.queryParams).toEqual({ '32': 'query', '2522': 'last' });
    expect(router.routerState.snapshot.root.fragment).toBe('summary');
  });

  it('round-trips numeric auxiliary outlet names and their matrix parameters', () => {
    const url = '/(32:node/node1;990=first//2522:node/node2;2522=second)';
    const tree = router.parseUrl(url);

    expect(tree.root.children['32'].segments[1].parameters).toEqual({ '990': 'first' });
    expect(tree.root.children['2522'].segments[1].parameters).toEqual({ '2522': 'second' });
    expect(router.serializeUrl(tree)).toBe(url);
  });

  // SFX has no named outlets; crafted outlet groups must not activate extra routes or leave a blank view.
  // Since 22.2.1 unconfigured nested groups no longer match the entity route and fall back to '**' instead.
  it.each([
    ['/node/node1/(a:/()//b:/())', ['node/:nodeName']],
    ['/(a:/()//b:/()//c:/())?p=1', ['']],
    ['/apps/(x:foo)', ['**']],
    ['/node/node1/(x:/(y:/()))', ['node/:nodeName', '**']],
  ])('ignores unconfigured auxiliary outlet groups in %s (GHSA-62vg-58rm-qff7)', async (url, patterns) => {
    expect(await router.navigateByUrl(url)).toBe(true);
    expect(patterns).toContain(matchedPattern());

    const snapshots: ActivatedRouteSnapshot[] = [];
    const walk = (s: ActivatedRouteSnapshot) => { snapshots.push(s); s.children.forEach(walk); };
    walk(router.routerState.snapshot.root);
    expect(snapshots.map(s => s.outlet).every(outlet => outlet === 'primary')).toBe(true);
    expect(snapshots.length).toBe(4);
    expect(await renderedText()).toBe('Essentials');
  });
});
