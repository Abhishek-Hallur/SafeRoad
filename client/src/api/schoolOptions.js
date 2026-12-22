import { api } from './client.js';

// Selectors must include records beyond the first page.
export async function schoolOptions(path, params = {}, signal) {
  const options = [];
  let page = 1;
  let lastPage;
  do {
    const { data } = await api.get(path, { params: { ...params, page, limit: 100 }, signal });
    options.push(...data.data);
    lastPage = data.meta?.totalPages || 1;
    page += 1;
  } while (page <= lastPage);
  return options;
}
