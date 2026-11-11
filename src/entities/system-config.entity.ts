import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { ConfigCategory, ConfigDataType } from '@/modules/system-config/domain/config.enums';

export { ConfigCategory, ConfigDataType };

@Entity('system_configs')
export class SystemConfig {
  @PrimaryColumn({ type: 'varchar', length: 100 })
  key!: string; // e.g., BLOCKCHAIN_DEPOSIT_TRX_TO_USDT_RATE

  @Column({ type: 'text' })
  value!: string;

  @Column({
    type: 'enum',
    enum: ConfigDataType,
    default: ConfigDataType.STRING,
  })
  type!: ConfigDataType;

  @Column({
    type: 'enum',
    enum: ConfigCategory,
    default: ConfigCategory.CORE,
  })
  category!: ConfigCategory;

  @Column({ type: 'varchar', length: 255 })
  name!: string; // Friendly name for UI, e.g., "Tỉ giá quy đổi TRX/USDT"

  @Column({ type: 'text', nullable: true })
  description?: string; // Detailed logic description

  @Column({ type: 'boolean', default: false })
  isReadOnly!: boolean; // If true, UI won't allow edit, only view

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
