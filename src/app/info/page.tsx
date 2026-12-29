import { permanentRedirect } from 'next/navigation';

export default function LegacyInfo() {
  permanentRedirect('/about');
}
