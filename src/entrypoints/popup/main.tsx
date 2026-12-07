import { bootUi } from '@/ui/boot';

void bootUi(async () => (await import('./App')).App);
