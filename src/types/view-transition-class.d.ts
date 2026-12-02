// csstype 3.1 predates `view-transition-class`; Animate UI's PageTransition sets it inline (React 19.3 canary renders it).
import 'csstype';

declare module 'csstype' {
  interface Properties {
    viewTransitionClass?: string;
  }
}
