import StockComparison from './StockComparison';
import { pageMeta } from '../../lib/seo';
export const metadata=pageMeta({
  title:{absolute:'Stock Comparison · CatalystPit'},
  description:'Compare stock financials, valuation, completed-session returns and correlations side by side using source-verified data.',
  path:'/compare',
  robots:{index:false,follow:true},
});
export default function ComparePage(){return <StockComparison />;}
