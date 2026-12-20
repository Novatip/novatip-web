const [slug, setSlug] = useState(initialSlug);
const [available, setAvailable] = useState<boolean | null>(null);
const [checking, setChecking] = useState(false);

const handleSlugChange = (nextValue: string) => {
  setSlug(nextValue);
  // Drop stale availability immediately on input so Rename cannot stay enabled.
  setAvailable(null);
};

useEffect(() => {
  const normalized = slug.trim();
  if (!normalized || normalized === initialSlug) {
    setChecking(false);
    setAvailable(null);
    return;
  }

  let cancelled = false;
  setAvailable(null);
  setChecking(true);

  const timer = window.setTimeout(async () => {
    try {
      const isAvailable = await checkSlugAvailability(normalized);
      if (!cancelled) {
        setAvailable(isAvailable);
      }
    } finally {
      if (!cancelled) {
        setChecking(false);
      }
    }
  }, 300);

  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}, [slug, initialSlug]);

const canRename =
  !checking &&
  available === true &&
  slug.trim().length > 0 &&
  slug.trim() !== initialSlug;