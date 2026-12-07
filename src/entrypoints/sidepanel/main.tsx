import { bootUi } from '@/ui/boot';
import './sidepanel.css';

void bootUi(async () => (await import('./App')).App);
