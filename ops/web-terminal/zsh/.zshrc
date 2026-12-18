# Loaded only by Zsh windows in the web terminal.
bindkey -e
setopt prompt_percent inc_append_history hist_ignore_dups hist_ignore_space
unsetopt prompt_subst
HISTFILE="$ZDOTDIR/history"
HISTSIZE=3000
SAVEHIST=2000
autoload -Uz compinit
compinit -D
_osher_prompt() {
  local last=$? branch label=''
  if (( ${+commands[git]} )); then
    branch=$(command git symbolic-ref --quiet --short HEAD 2>/dev/null) || \
      branch=$(command git rev-parse --short HEAD 2>/dev/null) || branch=''
    if [[ -n "$branch" ]]; then
      branch=${branch//\%/%%}
      # The Git string is literal; escape '%' before Zsh expands the prompt.
      label=" %F{cyan}⑂ %20>…>${branch}%>>%f"
    fi
  fi
  local result='%F{green}❯%f'
  if (( last != 0 )); then result="%F{red}× ${last} ❯%f"; fi
  PROMPT='%F{blue}◆ osher%f %F{cyan}▸%f %20>…>%~%>>'"${label}"$'\n'"${result} "
}
autoload -Uz add-zsh-hook
_osher_starship_bin="$ZDOTDIR/bin/starship"
if [[ -x "$_osher_starship_bin" && -r "$ZDOTDIR/starship.toml" ]]; then
  add-zsh-hook -d precmd _osher_prompt
  if [[ -z ${_osher_starship_ready-} ]]; then
    export STARSHIP_CONFIG="$ZDOTDIR/starship.toml"
    export STARSHIP_CACHE="$ZDOTDIR/starship-cache"
    if _osher_starship_init=$("$_osher_starship_bin" init zsh); then
      eval "$_osher_starship_init"
      typeset -g _osher_starship_ready=1
    else
      add-zsh-hook precmd _osher_prompt
    fi
    unset _osher_starship_init
  fi
else
  add-zsh-hook precmd _osher_prompt
fi
# Print once per shell (or on the first reload of this version).
if [[ -z ${_osher_logo_v1-} ]]; then
  typeset -g _osher_logo_v1=1
  _osher_banner_blue=$'\033[38;2;36;73;232m'
  _osher_banner_green=$'\033[38;2;24;101;72m'
  _osher_banner_reset=$'\033[0m'
  print -r -- ""
  print -r -- "  ${_osher_banner_blue}╭━━━━${_osher_banner_green}   ╭━━━╮${_osher_banner_reset}"
  print -r -- "  ${_osher_banner_blue}┃    ${_osher_banner_green}   ┃   ┃${_osher_banner_reset}"
  print -r -- "  ${_osher_banner_blue}╰━━━╮${_osher_banner_green}   ┃   ┃${_osher_banner_reset}"
  print -r -- "  ${_osher_banner_blue}    ┃${_osher_banner_green}   ┃   ┃${_osher_banner_reset}"
  print -r -- "  ${_osher_banner_blue}━━━━╯${_osher_banner_green}   ╰━━━╯${_osher_banner_reset}"
  print -P -- $'  %F{blue}%BWelcome to Osher%b%f\n  %F{cyan}DEPLOYMENT  /  ZSH%f\n'
  unset _osher_banner_blue _osher_banner_green _osher_banner_reset
fi
