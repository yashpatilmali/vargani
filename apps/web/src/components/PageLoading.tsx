// Shown while a page or its translations load. Has no text because translations may not be ready.
export function PageLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-busy="true">
      <span className="size-10 animate-spin rounded-full border-4 border-brand-100 border-t-brand-600" />
    </div>
  );
}
