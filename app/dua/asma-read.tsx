import { useLocalSearchParams } from 'expo-router';

import { isReadPart, type ReadPart } from '@/lib/asmaParts';
import { AsmaReader } from '@/ui/asmaReader';

/**
 * One part of the Asma page read one by one, as a screen of its own — `?part=`
 * names which (the 99 by default). The Asma page itself shows the same reader
 * inline since 2026-10-22; see `src/ui/asmaReader.tsx`.
 */
export default function AsmaReadScreen() {
  const params = useLocalSearchParams<{ part?: string }>();
  const part: ReadPart = isReadPart(params.part) ? params.part : 'ninety';
  return <AsmaReader key={part} part={part} titled />;
}
