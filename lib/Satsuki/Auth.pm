use strict;
#-------------------------------------------------------------------------------
package Satsuki::Auth;
use Satsuki::AutoLoader;
our $VERSION = '2.42';
################################################################################
# ■基本処理
################################################################################
#-------------------------------------------------------------------------------
# ●【コンストラクタ】
#-------------------------------------------------------------------------------
sub new {
	my $class = shift;
	my $self  = bless({ROBJ => shift}, $class);

	my $db = shift;
	$self->{DB} = $db;	# DBモジュール
	
	# ディフォルト値
	$self->{table} = "_user";
	$self->{extcol} = [];
	$self->{uid_max_length}  = 16;
	$self->{uid_lower_rule}  = 1;
	$self->{uid_underscore}  = 1;
	$self->{name_max_length} = 30;
	$self->{name_notag}      = 1;

	$self->{disallow_num_pass}=1;
	$self->{pass_min} = 8;
	$self->{expires}  = 14*86400;	# 14days
	$self->{renew_sec}= 3600;	# アクセスがあったとき、期限を延ばす間隔。0なら延ばさない

	$self->{sessions}    = 1;
	$self->{all_logout}  = 0;
	$self->{exists_admin}= -1;	# 初期値は-1

	$self->{fail_count_ip} = 15;	# 同じIPからの失敗の上限
	$self->{fail_count}  = 100;	# アカウントごとの失敗の上限
	$self->{fail_minute} = 10;
	
	$self->{logtext_max} = 128;	# ログ１要素あたりの最大文字数
	return $self;
}

1;
