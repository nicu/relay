import MDXComponents from '@theme-original/MDXComponents';
import Clip from '../components/Clip';
import Shot from '../components/Shot';

// Every MDX page can use <Shot name="…" alt="…" /> and
// <Clip name="…" alt="…" caption="…" /> without importing them.
export default { ...MDXComponents, Clip, Shot };
