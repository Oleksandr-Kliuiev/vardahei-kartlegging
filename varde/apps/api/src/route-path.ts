import type { FastifyRequest } from 'fastify';

/**
 * The path a rule judges a request by: the one of the route that answers it. The router decodes an address
 * before it looks for the route («/%61dmin» is «/admin»), so a rule that compares the address as it was
 * written does not see every request it is for (14.12). Nothing answers a path without a route but 404.
 */
export const routePath = (request: Pick<FastifyRequest, 'url' | 'routeOptions'>): string =>
  request.routeOptions.url ?? request.url.split('?')[0]!;
