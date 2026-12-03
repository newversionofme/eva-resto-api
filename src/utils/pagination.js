/**
 * Helper paginasi: membatasi nilai dari klien dan menyiapkan `meta` respons.
 */

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

/**
 * @param {{ page?: unknown, limit?: unknown }} query query yang sudah divalidasi Zod
 * @param {{ defaultLimit?: number, maxLimit?: number }} [options]
 * @returns {{ page: number, limit: number, skip: number, take: number }}
 */
export function parsePagination(query = {}, options = {}) {
  const defaultLimit = options.defaultLimit ?? DEFAULT_LIMIT;
  const maxLimit = options.maxLimit ?? MAX_LIMIT;

  const page = Math.max(1, Number.parseInt(query.page ?? DEFAULT_PAGE, 10) || DEFAULT_PAGE);
  const requestedLimit = Number.parseInt(query.limit ?? defaultLimit, 10) || defaultLimit;
  const limit = Math.min(Math.max(1, requestedLimit), maxLimit);

  return { page, limit, skip: (page - 1) * limit, take: limit };
}

/**
 * Bentuk objek `meta` standar untuk daftar terpaginasi.
 * @param {{ page: number, limit: number, total: number }} input
 * @returns {{ page: number, limit: number, totalItems: number, totalPages: number, hasNextPage: boolean, hasPrevPage: boolean }}
 */
export function buildPaginationMeta({ page, limit, total }) {
  const totalPages = limit > 0 ? Math.max(1, Math.ceil(total / limit)) : 1;
  return {
    page,
    limit,
    totalItems: total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

export default { parsePagination, buildPaginationMeta, DEFAULT_PAGE, DEFAULT_LIMIT, MAX_LIMIT };
