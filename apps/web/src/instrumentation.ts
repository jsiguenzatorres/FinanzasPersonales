import type { Instrumentation } from 'next';

/** Next lo llama con cada error del servidor que nadie atrapó. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { alertError } = await import('@/lib/alerts/send');
  await alertError(error, { route: context.routePath, method: request.method });
};
