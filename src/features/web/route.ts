//Web routing fpr web app. 
//The web app is a single page app, so we don't use a router library. 
//Instead, we read the current route from the window location and render the appropriate component. 
//We also provide a navigate function to change the route and update the window location.
export type Route = '/' | '/demo' | '/login' | '/app' | 'not-found';

export type Navigate = (
    route: Exclude<Route, 'not-found'>,
    replace?: boolean
) => void;

export function readRoute(): Route {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';

    return ['/', '/demo', '/login', '/app'].includes(path) ? path as Route : 'not-found';
}