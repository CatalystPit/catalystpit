import {BrandStyles,Footer,TopNav} from '../../lib/cp-shared';
import styles from './academy.module.css';
export default function AcademyShell({children}) {
  return <><BrandStyles/><TopNav active="Academy"/><main className={styles.shell} id="academy-content"><div className={styles.wrap}>{children}</div></main><Footer/></>;
}
