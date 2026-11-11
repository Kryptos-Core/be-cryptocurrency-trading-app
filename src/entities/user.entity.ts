import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryColumn } from 'typeorm';
import type { Deposit } from './deposit.entity';
import { ManagedWallet } from './managed-wallet.entity';
import type { Order } from './order.entity';
import { TreasuryOperation } from './treasury-operation.entity';
import { UserBinanceCredentials } from './user-binance-credentials.entity';
import type { Wallet } from './wallet.entity';
import type { WalletLedger } from './wallet-ledger.entity';
import type { Withdrawal } from './withdrawal.entity';
import type { LinkedWallet } from '../modules/blockchain/entities/linked-wallet.entity';
import type { OnchainTransaction } from '../modules/blockchain/entities/onchain-transaction.entity';

@Entity('users')
@Index('uk_users_email', ['email'], { unique: true })
export class User {
  @PrimaryColumn({ type: 'char', length: 36 })
  user_id!: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email!: string;

  @Column({ type: 'varchar', length: 255 })
  password_hash!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  first_name!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  last_name!: string;

  @Column({ type: 'bytea', nullable: true })
  two_fa_secret!: Buffer | null;

  @Column({
    type: 'enum',
    enum: ['ACTIVE', 'BANNED', 'PENDING'],
    default: 'ACTIVE',
  })
  status!: 'ACTIVE' | 'BANNED' | 'PENDING';

  @Column({
    type: 'enum',
    enum: ['TRADER', 'ADMIN', 'RISK_OFFICER', 'SUPPORT_AGENT', 'MARKET_MAKER', 'FINANCE_MANAGER'],
    default: 'TRADER',
  })
  role!: 'TRADER' | 'ADMIN' | 'RISK_OFFICER' | 'SUPPORT_AGENT' | 'MARKET_MAKER' | 'FINANCE_MANAGER';

  /** Đã xác minh định danh (CCCD/Passport) — tách khỏi role. */
  @Column({ type: 'smallint', default: 0 })
  identity_verified!: number;

  /** Đã xác minh email qua OTP (2FA hoặc luồng email liên hệ ví). Khác KYC. */
  @Column({ type: 'smallint', default: 0 })
  email_verified!: number;

  @Column({ type: 'varchar', length: 512, nullable: true })
  avatar_url!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  avatar_public_id!: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  fcm_token!: string | null;

  @Column({ type: 'smallint', default: 0 })
  two_fa_enabled!: number;

  @CreateDateColumn()
  created_at!: Date;

  @OneToMany('Wallet', 'user')
  wallets!: Wallet[];

  @OneToMany('Order', 'user')
  orders!: Order[];

  @OneToMany('Deposit', 'user')
  deposits!: Deposit[];

  @OneToMany('Withdrawal', 'user')
  withdrawals!: Withdrawal[];

  @OneToMany('WalletLedger', 'user')
  wallet_ledgers!: WalletLedger[];

  @OneToMany('LinkedWallet', 'user')
  linked_wallets!: LinkedWallet[];

  @OneToMany('OnchainTransaction', 'user')
  onchain_transactions!: OnchainTransaction[];

  @OneToMany(
    () => ManagedWallet,
    (managedWallet) => managedWallet.user,
  )
  managed_wallets!: ManagedWallet[];

  @OneToMany(
    () => TreasuryOperation,
    (operation) => operation.actor_user,
  )
  treasury_operations!: TreasuryOperation[];

  @OneToMany(
    () => UserBinanceCredentials,
    (cred) => cred.user,
  )
  binance_credentials!: UserBinanceCredentials[];
}
