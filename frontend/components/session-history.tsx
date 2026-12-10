'use client';

import { useEffect } from 'react';

export function SessionHistory() {
    useEffect(() => {
        function hideSnapshot(event: PageTransitionEvent) {
            if (event.persisted) document.body.style.visibility = 'hidden';
        }
        function verifyRestoredPage(event: PageTransitionEvent) {
            if (event.persisted) window.location.reload();
        }
        window.addEventListener('pagehide', hideSnapshot);
        window.addEventListener('pageshow', verifyRestoredPage);
        return () => {
            window.removeEventListener('pagehide', hideSnapshot);
            window.removeEventListener('pageshow', verifyRestoredPage);
        };
    }, []);
    return null;
}
