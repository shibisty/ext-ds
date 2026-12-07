import { bootUi } from '@/ui/boot';
import './options.css';

void bootUi(async () => (await import('./App')).App);
