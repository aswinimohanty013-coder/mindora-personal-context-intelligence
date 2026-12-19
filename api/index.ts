import { createMindoraApp } from '../backend/app.ts';
import { getSharedDatabase } from '../backend/db.ts';

const app = createMindoraApp(getSharedDatabase());

export default app;
