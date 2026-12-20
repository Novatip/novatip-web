const [slug, setSlug] = useState(initialSlug);
const [available, setAvailable] = useState<boolean | null>(null);
const [checking, setChecking] = useState(false);
const [checkError, setCheckError] = useState<string | null>(null);
const [retryNonce, setRetryNonce] = useState(0);

const isAbortError = (err: unknown): boolean => {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
};

const runAvailabilityCheck = useCallback(
  async (candidate: string, signal: AbortSignal) => {
    setAvailable(null);
    setCheckError(null);
    setChecking(true);

    try {
      const isAvailable = await checkSlug(candidate, { signal });
      if (signal.aborted) return;
      setAvailable(isAvailable);
    } catch (err) {
      if (signal.aborted || isAbortError(err)) {
        return;
      }
      setAvailable(null);
      setCheckError(
        err instanceof Error && err.message.trim().length > 0
          ? err.message
          : 'Could not check slug availability.',
      );
    } finally {
      if (!signal.aborted) {
        setChecking(false);
      }
    }
  },
  [checkSlug],
);

useEffect(() => {
  const normalized = slug.trim();
  if (!normalized || normalized === initialSlug) {
    setChecking(false);
    setAvailable(null);
    setCheckError(null);
    return;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => {
    void runAvailabilityCheck(normalized, controller.signal);
  }, 300);

  return () => {
    window.clearTimeout(timer);
    controller.abort();
  };
}, [slug, initialSlug, retryNonce, runAvailabilityCheck]);

const handleRetry = () => {
  setCheckError(null);
  setRetryNonce((n) => n + 1);
};

const canRename =
  !checking &&
  checkError === null &&
  available === true &&
  slug.trim().length > 0 &&
  slug.trim() !== initialSlug;