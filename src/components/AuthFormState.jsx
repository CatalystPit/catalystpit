'use client';
import { useAuth } from '@clerk/nextjs';
import { useEffect, useState } from 'react';

export default function AuthFormState() {
  const { isLoaded } = useAuth();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (isLoaded) return;
    const timeout = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timeout);
  }, [isLoaded]);
  if (isLoaded) return null;
  return <div role="status" style={{maxWidth:380, textAlign:'center', color:'#5A6458', marginBottom:16}}>
    {slow ? <>Sign-in is taking longer than expected. <button type="button"
      onClick={() => window.location.reload()} style={{color:'#1E5C38', cursor:'pointer'}}>Retry</button></>
      : 'Loading secure account access…'}
  </div>;
}
