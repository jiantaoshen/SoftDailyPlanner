import type { Schedule, Task } from '../../shared/models/types';
import type { DailyPlan } from '../planning/planner';
export function updateTodayWidget(tasks: Task[], events: Schedule[], exclusions?: unknown[], plans?: DailyPlan[], now?: Date): Promise<void>;
