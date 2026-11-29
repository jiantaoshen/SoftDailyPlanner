import type { Page, Task } from '../models/types';
import { api } from './api';

// Read every page so calendar markers and progress do not silently omit tasks.
export async function fetchTasks(range?: { first: string; last: string }, client = api): Promise<Task[]> {
  const filter = range ? `&from=${range.first}&to=${range.last}` : '';
  const path = `/activities?mode=flexible&includeDone=true&pageSize=100${filter}`;
  const first = await client<Page<Task>>(`${path}&all=true`);
  const tasks = [...first.items];
  // Preserve compatibility with other clients implementing the paged contract.
  for (let page = 2; tasks.length < first.total; page++) {
    const part = await client<Page<Task>>(`${path}&page=${page}`);
    if (!part.items.length) break;
    tasks.push(...part.items);
  }
  return tasks;
}
